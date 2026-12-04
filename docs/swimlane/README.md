# Swimlane Petri Nets

Model processes with several actors, such as a customer, a shop and a courier, as one Petri net. Each actor gets its own **lane**. Lanes interact only through **handovers**: places that one lane fills and exactly one other lane empties.

![Swimlane editor with the OrderProcess example](images/editor-overview.png)

*The example net [`examples/OrderProcess.pnml`](examples/OrderProcess.pnml): three lanes and three handovers. `delivery` hands over from Courier to Customer, and its pipe crosses the Shop lane.*

The files stay ordinary PNML P/T nets: lanes are pages, and handovers are places with reference places. Any PNML tool can read them, and flattening them gives a plain P/T net for analysis. The exact format, rules and metamodel are in the [specification](spec.md).

## Contents

- [Quick start](#quick-start)
- [Concepts](#concepts)
- [Examples](#examples)
- [Using the editor](#using-the-editor)
- [Rules](#rules)
- [File format](#file-format)
- [Checking files from the command line](#checking-files-from-the-command-line)
- [Files in this folder](#files-in-this-folder)

## Quick start

```bash
pip install flask
python app.py --swimlane
```

Open <http://localhost:5000>. A new net starts with two empty lanes.

To open the example directly:

```bash
python app.py --swimlane --models docs/swimlane/examples
```

Then go to <http://localhost:5000/?model=/models/OrderProcess.pnml>. Nets opened this way are saved back into the same file with Save or <kbd>Ctrl</kbd>+<kbd>S</kbd>, without a dialog.

## Concepts

| Concept | What it is | How it looks |
|---|---|---|
| **Lane** | One actor. Owns its places, transitions, arcs and pages. | A full-width band with its name in the title bar on the left. Can be colored. |
| **Handover** | The only connection between two lanes. Tokens go from exactly one *sending* lane to exactly one *receiving* lane. | Two half-circles pinned to the lane borders: a solid one in the sending lane (with tokens and name) and a dashed one in the receiving lane. |
| **Pipe** | Connects the two halves of a handover between lanes that aren't neighbours. | A double line across the lanes in between. It doesn't belong to those lanes. |
| Place, transition, timed transition, reference, page, arc, inhibitor arc | As in the default editor, but always inside one lane. | As in the default editor. |

A handover reads like a message: the sending lane puts tokens in, and the receiving lane takes them out. It starts empty.

## Examples

All examples are in [`examples/`](examples/). Open one with `python app.py --swimlane --models docs/swimlane/examples` and `http://localhost:5000/?model=/models/<file>`.

| Example | Lanes | Shows |
|---|---|---|
| [`OrderProcess.pnml`](examples/OrderProcess.pnml) | Customer, Shop, Courier | The basic flow; a handover between non-neighbouring lanes (pipe across Shop); a timed transition |
| [`RequestResponse.pnml`](examples/RequestResponse.pnml) | Client, Server | A cycle with handovers in both directions; the server is a resource (`ready`) that is taken and given back |
| [`ProducerConsumer.pnml`](examples/ProducerConsumer.pnml) | Producer, Consumer | A bounded buffer: the producer has 3 `credits`, and each acknowledged item returns one. An **inhibitor arc from a handover input** lets the consumer end its shift only while no item is waiting |
| [`LoanApplication.pnml`](examples/LoanApplication.pnml) | Applicant, Clerk, RiskAssessment, Manager | Four lanes; a **sub-page** (`Scoring`) inside a lane; a **reference** within a lane (`scoreRef`); a **choice** (approve or reject) with one handover per outcome; two handovers that skip two lanes |

![LoanApplication example](images/example-loan-application.png)

## Using the editor

### Toolbar

| Tool | Use |
|---|---|
| **Select** | Move and select. Drag nodes, also into other lanes. |
| **Place / Discrete Tx / Timed Tx** | Click inside a lane to create. |
| **Ref Place / Ref Tx** | Click to place, then click the target. The target must be in the same lane. |
| **Page** | A sub-page to structure a lane. |
| **Lane** | Adds a lane at the bottom. |
| **Handover** | Click in the sending lane where the handover should be, then anywhere in the receiving lane. |
| **Arc / Inhibitor** | Click the source, then the target. Both must be in the same lane. |
| **Token** | Adds a token to a place. Handovers always start empty. |
| **Delete** | Click a node, arc, page or lane title. |
| **Clear** | Start over with two empty lanes. |

### Working with lanes

- **Reorder:** drag a lane's title bar up or down. The lane takes its content along, and handovers move to their new borders.
- **Resize:** drag a lane's bottom edge to change its height. Drag the right edge to change the width of all lanes.
- **Rename:** double-click the title bar.
- **Right-click menu:** right-click anywhere in a lane to color it, rename it, add a lane below it, or delete it. Deleting a lane removes everything in it, including the handovers to and from it.

![Right-click menu of a lane](images/editor-menu.png)

### Working with handovers

- Drag either half to move the handover along the borders; both halves move together.
- Double-click a half to rename the handover. Both halves keep the same name.
- Draw arcs *into* the solid half from transitions of the sending lane, and arcs *out of* the dashed half to transitions of the receiving lane. An inhibitor arc from the dashed half is allowed too, for example "only if no message is waiting".
- Deleting either half deletes the whole handover.

### Moving nodes between lanes

Drag a node or page into another lane to move it there. If it is still connected to its old lane by arcs or references, the move is undone and a message explains why. To move connected parts, remove the connections first, or replace them with a handover.

### Problem panel

The editor checks the [rules](#rules) all the time. The panel at the top right shows **✓ Valid swimlane net**, or lists each problem with its rule number. Elements involved are outlined in red, and clicking a problem scrolls to it.

![A net with an arc that crosses lanes](images/editor-problems.png)

Most problems can't be created in the editor, because it refuses those actions up front with a message. The panel matters mostly for files written by hand or by other tools. A net with problems can still be saved; the message after saving says how many there are.

### Opening other nets

| File | What happens |
|---|---|
| Swimlane net | Opened as saved. |
| Plain PNML net (no swimlanes) | Everything is put into a single lane, and you can split it up from there. |
| Elements outside every lane | Put into the first lane, with a message. |

### Dark mode

The 🌙 button at the bottom left switches to dark mode. Lane colors are toned down to match.

![Dark mode](images/editor-dark.png)

### Keyboard

| Key | Action |
|---|---|
| <kbd>Ctrl</kbd>+<kbd>S</kbd> | Save |
| <kbd>Delete</kbd> / <kbd>Backspace</kbd> | Delete the selected element or lane |
| <kbd>Esc</kbd> | Back to Select, close the menu |
| Mouse wheel | Zoom |
| Middle mouse button, or drag on empty space | Pan |

## Rules

A net is a valid swimlane net if:

| Rule | In short |
|---|---|
| R1–R4 | The net has the swimlane marker. All content is in lanes. Lanes are not nested. Lane numbers are 0…n−1. |
| R5 | Arcs never cross a lane boundary. |
| R6 | Ordinary references stay in their lane and never point to a handover. |
| R7 | Every handover has exactly one input, and it is in a different lane. |
| R8 | Tokens go into a handover only in the sending lane, and come out only in the receiving lane. |
| R9 | Handovers start with 0 tokens. |
| R10 | Handovers sit directly in a lane, not inside a page. |
| R11 | Swimlane markers only appear on the element types they belong to. |

The full rules, with a formal definition, are in [spec.md, section 5](spec.md#5-validity-rules).

## File format

A swimlane net is a PNML P/T net with a few annotations under the tool name `de.tudresden.inf.st.pnml.swimlane`:

```xml
<net id="OrderProcess" type="http://www.pnml.org/version-2009/grammar/ptnet">
  <toolspecific tool="de.tudresden.inf.st.pnml.swimlane" version="0.1">
    <swimlaneNet orientation="horizontal"/>
  </toolspecific>
  <page id="root">
    <page id="Customer">                                  <!-- lane -->
      <toolspecific tool="de.tudresden.inf.st.pnml.swimlane" version="0.1">
        <lane order="0" color="#fde68a"/>
      </toolspecific>
      <place id="order">                                  <!-- handover place (sending side) -->
        <toolspecific tool="de.tudresden.inf.st.pnml.swimlane" version="0.1"><handover/></toolspecific>
      </place>
      …
    </page>
    <page id="Shop">
      …
      <referencePlace id="order_in" ref="order">          <!-- handover input (receiving side) -->
        <toolspecific tool="de.tudresden.inf.st.pnml.swimlane" version="0.1"><handoverIn/></toolspecific>
      </referencePlace>
    </page>
  </page>
</net>
```

Timed transitions and inhibitor arcs use the same annotations as the default editor. Details are in [spec.md, section 4](spec.md#4-pnml-mapping).

## Checking files from the command line

```bash
python docs/swimlane/validate.py my-net.pnml --schema
```

This prints `valid swimlane net`, or every problem with its rule number. The exit code is 1 if a file is invalid, so the command can be used in CI. `--schema` also checks the XML against [`swimlane.rng`](swimlane.rng) and needs `lxml`. The same schema works with `xmllint --relaxng`.

## Files in this folder

| File | Content |
|---|---|
| [`spec.md`](spec.md) | Specification: concepts, formal definition, PNML mapping, rules, notation |
| [`swimlane.ecore`](swimlane.ecore) | Metamodel (EMF), with the rules as OCL invariants |
| [`swimlane.rng`](swimlane.rng) | RELAX NG schema for the XML |
| [`validate.py`](validate.py) | Rule checker |
| [`examples/`](examples/) | Example nets (see [Examples](#examples)) |
| [`images/`](images/) | Screenshots used on this page |
