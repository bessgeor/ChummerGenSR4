# Design

## Decisions

- **The number comes from the table the retro read.** The same rows can be built again from the eval records for later runs, so no new data is collected and no model judges the result.
- **Two kinds of number are enough to start:** the share of rows whose field is or contains a value, and the mean of a numeric field. A field inside a list looks at every entry. A problem that neither can show is a sign that the records lack something, which is itself a finding.
- **The program enforces it, not the prompt.** An answer is invalid when no row has the field, when the field names a single row (its id or a time), when the value is a whole sentence, when the target is reached today, or when the runs the finding names reach it. The job then gets the reasons and answers again, as with other invalid answers.
- **As many later rows as the finding was made from decide,** at least 5 and at most 40, always the newest. A rare problem would otherwise look solved after a few runs without it.
- **The result is worked out when it is asked for** and never stored, so a problem that comes back shows as not reached again.
- **Rows without the number are left out of a mean,** such as a job whose cost is not known, and do not count toward the rows that decide.
- **Hidden subjects stay hidden:** later rows leave out the same half as the table did.
- **What this cannot see:** whether the number is the best one for the problem. The finding says why it chose it, for a person to read.
