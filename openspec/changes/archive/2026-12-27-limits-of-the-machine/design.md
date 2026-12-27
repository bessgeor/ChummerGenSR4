# Design

- **The same locks as today, in another folder.** A place is a lock of the operating system that ends with its process, so a killed loop gives its places back. The folder is the one that already holds the desktop lock and the profile.
- **The pool takes the shared place itself**, so both pools behave alike. The runner of the model jobs no longer does it.
- **No order between processes.** Whoever looks first after a place is free gets it. Each process keeps its own order. Priorities between goals are milestone 6.
- **The memory gate stays per process.** It reads the machine's free memory. Two processes may start one piece of work each at the moment memory recovers; with a threshold of 4 GB that is harmless.
