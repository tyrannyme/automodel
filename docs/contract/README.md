# What callers can rely on

Scripts and agents use CatKit through two doors: the `catkit` command and the MCP server that
`catkit mcp` starts. These pages say what both promise, exactly enough to write a program that can
take their place. [The command](../cli.md) and [CatKit over MCP](../mcp.md) are the short pages for
using them.

| File                                 | What it holds                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------------- |
| [operations.json](operations.json)   | Every operation: its name, input, result and rules. Made from the code          |
| [command.md](command.md)             | How arguments become input, what is printed, exit codes, errors, variables      |
| [mcp.md](mcp.md)                     | The handshake, the tools a client sees, how results and errors look             |
| [engine.md](engine.md)               | Names, jobs, claims and repeated requests, and the engine that all callers share |
| [scripts.md](scripts.md)             | What a model script may use, its limits and its errors                          |
| [The cases](../../tests/contract/README.md) | Runs that hold any program to all of this                                |

What a pack is on disk is in [docs/format](../format/).

## What is promised

- **Names and shapes.** Operations, their aliases, commands, flags, fields, results, error codes and
  exit codes stay. A result may gain a field, so ignore one you don't know. An input never does
  that: an unknown field is refused.
- **Texts.** Read `code`, `details` and the exit code; `message` and `next` are for whoever reads
  them, and their wording may change. They do promise this: `message` names what is wrong, and a
  command or tool that `next` names exists and can be run as it is written, once its CAPITALS are
  filled in.
- **Descriptions** in `operations.json` are what agents read to choose a tool, so a replacement
  needs them word for word. They change when agents misread them.
- **Pictures** promise their kind, their size and what they show, not their pixels. **Measured
  numbers** are metres or whole counts, right to a millimetre.
- **Order.** Lists keep the order that their operation's description gives. JSON's fields have none.

## Reading operations.json

`pnpm contract` writes it, and a test fails while it is out of date. A change there is a change that
callers can see.

`operations` holds one entry for each:

| Field                          | What it says                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------- |
| `name`, `aliases`              | What MCP clients and `catkit tool` call it. Aliases work and are listed nowhere    |
| `summary`, `description`       | The texts that lists and searches show                                          |
| `kind`                         | `read` changes nothing. `write` is done at once. `model`, `render`, `review` and `build` are [jobs](engine.md#jobs) |
| `job`                          | The same, as true or false                                                      |
| `annotations`                  | What MCP clients are told                                                       |
| `listed`, `listedFields`       | Whether an MCP client's list has it, and which fields it shows [in full](mcp.md#the-list) |
| `person`                       | Only a person's: MCP doesn't offer it. The command does                         |
| `cli`                          | The command's words, and the fields that go by place after them                 |
| `perOwner`                     | A [repeated request](engine.md#the-same-request-twice) counts only for the caller that made it |
| `input`                        | The JSON Schema of the input that callers are shown                             |
| `limits`                       | What the input is also held to and the schema leaves out, see below             |
| `rules`                        | What fields need of each other, in words                                        |
| `examples`                     | A value for each field that takes JSON. Help shows them                          |
| `result`                       | The JSON Schema of the answer, or `"job"`: whatever that job's operation answers |
| `images`                       | Which pictures come with it                                                     |
| `notPassed`                    | When it counts as answered with no: exit code 8                                 |

`limits` goes by the field's path. `models[].name` is a field of each item, and `kinds{}` is each
value of an object with free names.

| Limit                    | Meaning                                                                    |
| ------------------------ | -------------------------------------------------------------------------- |
| `id`                     | An ID in the end. Callers may give a [name](engine.md#names-and-ids) where that page says so |
| `minLength`, `maxLength` | Of a text                                                                  |
| `pattern`, `format`      | A text's form                                                              |
| `null`                   | `null` is taken, and means what the field's description says               |
| `name`                   | The pattern of the free names                                              |

`commands` are the commands that aren't operations, `mcp` is what a client is told and the order of
its list, and `definitions` holds the parts that several schemas share. A schema's `$ref` names one.

### Fields that any result may have

An operation's `result` leaves these out, unless they are its own:

| Field      | When                                                                                      |
| ---------- | ----------------------------------------------------------------------------------------- |
| `images`   | It made pictures: their full paths. They go after a day, unless the pack keeps them       |
| `warning`  | The work is done, but something around it went wrong, such as a record that couldn't be saved |
| `repeat`   | `true` when this is the answer to an [earlier, equal request](engine.md#the-same-request-twice) |
| `remarks`  | A text: the person has left remarks in this pack that wait for an answer. Not on the remark operations |
| `pictures` | A text: the pictures were drawn without a graphics card, so their light is plain           |

An answer that isn't an object, which no operation gives today, would be `{"result": …}` beside
these.
