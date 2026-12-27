using Mono.Cecil; using Mono.Cecil.Cil;
bool Gen(MemberReference m)=>m.FullName.Contains('<')&&(m.Name.Contains('<')||(m.DeclaringType!=null&&m.DeclaringType.FullName.Contains('<')));
Dictionary<string,MethodDefinition> L(string p)=>ModuleDefinition.ReadModule(p).GetTypes().SelectMany(t=>t.Methods).Where(m=>m.HasBody).GroupBy(m=>m.FullName).ToDictionary(g=>g.Key,g=>g.First());
string Op(Instruction i)=>i.Operand switch{ MethodReference m=>m.FullName, FieldReference f=>f.FullName, string s=>"\""+s, TypeReference t=>t.FullName, _=>""};
string Exact(MethodDefinition m)=>string.Join("\n",m.Body.Instructions.Select(i=>i.OpCode.Code+" "+(i.Operand is Instruction t?t.Offset.ToString():i.Operand is Instruction[] a?string.Join(",",a.Select(x=>x.Offset)):Op(i)+(Op(i)==""?i.Operand?.ToString():""))));
string Uses(MethodDefinition m)=>string.Join("\n",m.Body.Instructions.Select(Op).Where(s=>s!=""&&!s.Contains('<')).Distinct().Order());
string Seq(MethodDefinition m)=>string.Join("\n",m.Body.Instructions.Where(i=>i.OpCode.Code is Code.Call or Code.Callvirt or Code.Ldstr or Code.Newobj or Code.Stfld).Select(Op).Where(s=>!s.Contains('<')));
var a=L(args[0]);var b=L(args[1]);
Console.WriteLine($"all: {a.Count} vs {b.Count}");
var wa=a.Where(k=>!Gen(k.Value)).ToDictionary(k=>k.Key,k=>k.Value);var wb=b.Where(k=>!Gen(k.Value)).ToDictionary(k=>k.Key,k=>k.Value);
Console.WriteLine($"written: {wa.Count} vs {wb.Count}; only in 1: {wa.Keys.Except(wb.Keys).Count()}; only in 2: {wb.Keys.Except(wa.Keys).Count()}");
foreach(var k in wa.Keys.Except(wb.Keys).Concat(wb.Keys.Except(wa.Keys)).Take(10))Console.WriteLine("  "+k);
var both=wa.Keys.Where(wb.ContainsKey).ToList();
Console.WriteLine($"same instructions: {both.Count(k=>Exact(wa[k])==Exact(wb[k]))}; same call order: {both.Count(k=>Seq(wa[k])==Seq(wb[k]))}; same calls, texts and fields: {both.Count(k=>Uses(wa[k])==Uses(wb[k]))} of {both.Count}");

bool Noise(string s,HashSet<string> other)=>s.StartsWith("System.String System.String::Concat")||s.EndsWith("::ToString()")||s.EndsWith("::ToString(System.String)")||(!s.Contains("::")&&!s.StartsWith("\""));
var rest=both.Where(k=>Uses(wa[k])!=Uses(wb[k])).ToList();int concat=0,ctor=0,other=0;
foreach(var k in rest){var x=Uses(wa[k]).Split('\n').ToHashSet();var y=Uses(wb[k]).Split('\n').ToHashSet();
 var m=x.Except(y).Where(s=>!Noise(s,y)).ToList();var p=y.Except(x).Where(s=>!Noise(s,x)).ToList();
 if(wa[k].IsConstructor&&m.Count==0&&p.All(s=>s.Contains(wa[k].DeclaringType.FullName+"::")||s.StartsWith("System.Guid")))ctor++;
 else if(m.Count==0&&p.Count==0)concat++; else{other++;Console.WriteLine(k);foreach(var s in m)Console.WriteLine("   - "+s);foreach(var s in p)Console.WriteLine("   + "+s);}}
Console.WriteLine($"default field values {ctor}, joining texts {concat}, other {other}");
string Nums(MethodDefinition m)=>string.Join(",",m.Body.Instructions.Select(i=>i.Operand).Where(o=>o is int or double or long or float or sbyte).Select(o=>Convert.ToDouble(o).ToString()).Where(s=>s!="0").Distinct().Order());
var nd=both.Where(k=>Nums(wa[k])!=Nums(wb[k])).ToList();Console.WriteLine($"different numbers: {nd.Count}");foreach(var k in nd.Take(8))Console.WriteLine($"  {k}: {string.Join(",",Nums(wa[k]).Split(',').Except(Nums(wb[k]).Split(',')))} | {string.Join(",",Nums(wb[k]).Split(',').Except(Nums(wa[k]).Split(',')))}");
