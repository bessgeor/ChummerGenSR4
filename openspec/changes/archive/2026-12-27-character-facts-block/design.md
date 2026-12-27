# Design

## Found by its place, not by its name

Discovery needs a reader and does not care what it is called, so it takes the one block listed for `read-fixtures`.
Several would leave open whose facts count, so that is a setup error.

## One run for all files

Starting a program for each of 20 characters would cost a second at each of the points where discovery seals a
context. One run reads them all in a tenth of a second. It reads every file before it answers, so one failure names
every broken file and not only the first.

A context holds a copy of each character, and the facts are read from that copy, whose hash the context records. The
settings file a character names lies beside the original, so the block gets both paths.

## The harness does not know the facts

The context's schema now takes any named facts. The block gives them in the order the old schema had, so the prompts do
not change. Contexts that were sealed before can still be read.

## Repairs

The reader was on the list of files a repair may change, and stays there. The list now takes the files of the project's
blocks that judge nothing from the project's own list, which only a person changes. A repair is made in the harness's
repository. Once the project has a repository of its own, its blocks are therefore out of reach until repairs can be
made there, which belongs to the change that splits the two.

The versions of the three prompts that show the list go up, so runs before and after are counted apart.
