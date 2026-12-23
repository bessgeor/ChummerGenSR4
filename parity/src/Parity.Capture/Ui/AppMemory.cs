using System.ComponentModel;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
using Parity.Capture.Interop;

namespace Parity.Capture.Ui;

/// <summary>
/// A block of memory in the process of a window. The messages of the common controls take addresses in their own process,
/// so what is sent to them and what they answer goes through it.
/// </summary>
internal sealed class AppMemory : IDisposable
{
    private readonly SafeProcessHandle _process;

    public AppMemory(IntPtr window, int size)
    {
        _ = NativeMethods.GetWindowThreadProcessId(window, out int processId);
        _process = NativeMethods.OpenProcess(NativeMethods.ProcessVmAccess | NativeMethods.ProcessQueryLimited, false, processId);
        Address = _process.IsInvalid
            ? IntPtr.Zero
            : NativeMethods.VirtualAllocEx(_process, IntPtr.Zero, size, NativeMethods.MemCommitReserve, NativeMethods.PageReadWrite);
        if (Address == IntPtr.Zero || !NativeMethods.IsWow64Process(_process, out bool is32Bit))
        {
            Win32Exception failure = new(Marshal.GetLastWin32Error(), "Could not reach the app's memory.");
            Dispose();
            throw failure;
        }

        Is32Bit = is32Bit;
    }

    public IntPtr Address { get; }

    /// <summary>Whether addresses in the process have four bytes.</summary>
    public bool Is32Bit { get; }

    public T Read<T>()
        where T : unmanaged =>
        MemoryMarshal.Read<T>(Read(0, Marshal.SizeOf<T>()));

    public byte[] Read(int offset, int count)
    {
        byte[] value = new byte[count];
        return NativeMethods.ReadProcessMemory(_process, Address + offset, value, count, out _)
            ? value
            : throw new Win32Exception(Marshal.GetLastWin32Error(), "Could not read the app's memory.");
    }

    public bool TryWrite<T>(T value)
        where T : unmanaged
    {
        byte[] bytes = new byte[Marshal.SizeOf<T>()];
        MemoryMarshal.Write(bytes, in value);
        return TryWrite(0, bytes);
    }

    /// <summary>Whether the memory took the bytes; that of a process that ended does not.</summary>
    public bool TryWrite(int offset, byte[] value) => NativeMethods.WriteProcessMemory(_process, Address + offset, value, value.Length, out _);

    public void Dispose()
    {
        if (Address != IntPtr.Zero)
        {
            NativeMethods.VirtualFreeEx(_process, Address, 0, NativeMethods.MemRelease);
        }

        _process.Dispose();
    }
}
