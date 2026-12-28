# Design

## Two files instead of standard input and output

A block gets the path of its request and the path of its answer. Standard output would be mixed with whatever a tool
prints, and a .NET program on Windows writes it in the machine's code page, which breaks names that are not ASCII. Both
files stay in the run's folder beside the output, so a run can be read later.

## A block that broke has judged nothing

`failed` is an answer: the work is not good, and a finding says why. A block that crashed, ran out of time, wrote
nothing or something that breaks the contract gave no answer, so it is a setup error, never a pass and never a fail of
the work. An answer that names proof which is not there counts as broken, too.

## The place tells whether a block judges

George allowed the harness to repair a project's own block, but only to propose a change of one that judges. An entry
could say of itself that it does not judge, and be wrong. So the place decides: a block for any of a goal's four places
judges, one that only reads fixture files does not.

## The names

The core's list is code, since its blocks are. Today it has the rounds of developer and reviewer, kept against any
replacement. A pack's or a project's list is a file that a person writes. Two packs with the same name in them are
refused, since no order between packs would be more right than the other.

## Tools compared

The harness already starts programs, ends their process trees and reads documents against a schema, so what is new is
small. SARIF and reviewdog's format describe findings in code; both have many fields a block would never fill, and no
place for outcome, proof or a task. A block that wraps a tool can turn its report into our short findings. Protocols for
plugins that keep running, such as the Model Context Protocol, bring a session and a server for what is one question
and one answer.

## No JSON Schema in `contracts/` yet

The generated C# there is compiled into the capture runner, and a changed runner retakes every case. The first block is
a Node program, so nothing in C# reads the envelope. The first one that does brings the schema, generated only for it.

## Limits

A block runs as the user. It gets no keys through its environment, but it could read files, so a person reads a block
before listing it. On Linux a block's own children can outlive its time limit; on Windows the whole process tree ends.

## Evidence

Tests start real Node programs. No block of a project exists yet; the reader of character files is the next change.
