# Swimlane Petri Nets: Specification

| | |
|---|---|
| Version | 0.1 (draft) |
| Tool name | `de.tudresden.inf.st.pnml.swimlane` |
| Base format | PNML 2009, P/T nets (`http://www.pnml.org/version-2009/grammar/ptnet`) |
| Files | [`swimlane.ecore`](swimlane.ecore) (metamodel), [`swimlane.rng`](swimlane.rng) (XML schema), [`validate.py`](validate.py) (rule checker), [`examples/`](examples/) |

The key words MUST, MUST NOT, SHOULD and MAY are used as in RFC 2119.

## 1. Purpose

A swimlane Petri net is a P/T net whose places and transitions are divided among **lanes**. Each lane stands for one actor, such as a role, an organisational unit, a machine or a software component. Lanes interact only through **handovers**: a place that the sending lane fills and the receiving lane empties.

The extension is designed so that:

1. **Every swimlane net is a valid PNML P/T net.** Lanes are pages and handovers are places with reference places. Any PNML tool can read the file.
2. **The behaviour is a plain P/T net.** Resolving pages and references (flattening) gives an ordinary P/T net, so existing analysis applies unchanged.
3. **Lane information is an annotation.** It lives in `<toolspecific>` elements, and the rules in section 5 can be checked without the editor.

## 2. Concepts

| Concept | Meaning |
|---|---|
| **Swimlane net** | The whole model: one P/T net plus an ordered list of lanes. |
| **Lane** | A named band of the diagram that owns places, transitions, arcs and sub-pages. Lanes are flat: a lane never contains another lane. |
| **Handover place** | A place in the *sending* lane. Transitions of the sending lane put tokens into it. |
| **Handover input** | A reference to a handover place, located in the *receiving* lane. Transitions of the receiving lane take tokens out of it. |
| **Handover** | The pair of a handover place and its handover input. Exactly one sending lane, exactly one receiving lane, which can be any two different lanes. |
| **Sub-page** | An ordinary PNML page inside a lane, used to structure that lane's content. |

## 3. Formal definition

A **swimlane net** is a tuple *SN = (N, L, <, H, λ, ρ)* where

- *N = (P, T, F, I, W, m₀)* is a P/T net with places *P*, transitions *T*, arcs *F ⊆ (P×T) ∪ (T×P)*, inhibitor arcs *I ⊆ P×T*, arc weights *W* and initial marking *m₀*. *N* is the flattened net: every reference is identified with the place or transition it points to.
- *L* is a finite, non-empty set of lanes, totally ordered by *<* (the top-to-bottom order of the bands).
- *H ⊆ P* is the set of handover places.
- *λ : (P ∪ T) → L* assigns every place and transition to its lane. For a handover place *h*, *λ(h)* is the **sending lane**.
- *ρ : H → L* assigns every handover place its **receiving lane**.

such that for every handover place *h ∈ H*:

- (S1) *ρ(h) ≠ λ(h)*. A lane does not hand over to itself.
- (S2) *•h ⊆ { t ∈ T | λ(t) = λ(h) }*. Only transitions of the sending lane produce into *h*.
- (S3) *h• ⊆ { t ∈ T | λ(t) = ρ(h) }*, including inhibitor arcs from *h*. Only transitions of the receiving lane consume from or test *h*.
- (S4) *m₀(h) = 0*. A handover starts empty.

and for every arc *(x, y) ∈ F ∪ I* with *x, y ∉ H*:

- (S5) *λ(x) = λ(y)*. Apart from handovers, no arc crosses a lane boundary.

**Lane view.** Each lane *l* defines an open net *N_l*. Its inner part is the subnet of the places and transitions with *λ = l* that are not handover places. Its output interface is *{ h ∈ H | λ(h) = l }* and its input interface is *{ h ∈ H | ρ(h) = l }*. *N* is the composition of all *N_l* over their shared interface places. S1–S5 guarantee that every interface place connects exactly one producing lane to exactly one consuming lane.

## 4. PNML mapping

### 4.1 Overview

| Concept | PNML element | Toolspecific content |
|---|---|---|
| Swimlane net | `<net type="…/ptnet">` | `<swimlaneNet orientation="horizontal"/>` |
| Diagram page | the single `<page>` directly under `<net>` | none |
| Lane | `<page>` directly inside the diagram page | `<lane order="n" color="#rrggbb"/>` (`color` optional) |
| Sub-page | `<page>` inside a lane or sub-page | none |
| Place / transition / arc | `<place>`, `<transition>`, `<arc>` | none (other tools' toolspecifics are kept) |
| Reference | `<referencePlace>`, `<referenceTransition>` | none |
| Handover place | `<place>` directly inside a lane | `<handover/>` |
| Handover input | `<referencePlace ref="…">` directly inside a lane | `<handoverIn/>` |

Every toolspecific element of this extension is written as

```xml
<toolspecific tool="de.tudresden.inf.st.pnml.swimlane" version="0.1">
  <!-- exactly one of: swimlaneNet, lane, handover, handoverIn -->
</toolspecific>
```

Its content elements are in the PNML namespace, so they need no prefix in a document with `xmlns="http://www.pnml.org/version-2009/grammar/pnml"`.

### 4.2 Net

```xml
<net id="OrderProcess" type="http://www.pnml.org/version-2009/grammar/ptnet">
  <name><text>OrderProcess</text></name>
  <toolspecific tool="de.tudresden.inf.st.pnml.swimlane" version="0.1">
    <swimlaneNet orientation="horizontal"/>
  </toolspecific>
  <page id="root"> … lanes … </page>
</net>
```

- The net MUST carry exactly one `swimlaneNet` toolspecific. A net without it is not a swimlane net, and the rules below don't apply.
- `orientation` MUST be `horizontal` in version 0.1. `vertical` is reserved.
- The net MUST contain exactly one page, the **diagram page**. Its id is not fixed; the editor writes `root`.

### 4.3 Lane

```xml
<page id="Customer">
  <name><text>Customer</text></name>
  <toolspecific tool="de.tudresden.inf.st.pnml.swimlane" version="0.1">
    <lane order="0" color="#fde68a"/>
  </toolspecific>
  <graphics><position x="0" y="0"/><dimension x="1000" y="200"/></graphics>
  … places, transitions, references, arcs, sub-pages …
</page>
```

- `order` is a non-negative integer: the position of the lane, from the top (0) to the bottom. The `order` values of all lanes MUST be exactly 0 … n−1.
- `color` is optional: a background color for the lane, written `#rrggbb`. It is presentation only and has no effect on validity or behaviour. Without it, tools use their default lane colors.
- The lane's name is the page's `<name>`. If the name is missing, the page id is used.
- `graphics` is informative; `order` is authoritative. For horizontal orientation, a tool SHOULD write all lanes with the same `x` and width, stacked without gaps in `order`. When reading, a tool MAY recompute lane bounds from `order` and the heights.

### 4.4 Handover

```xml
<!-- in the sending lane -->
<place id="order">
  <name><text>order</text></name>
  <toolspecific tool="de.tudresden.inf.st.pnml.swimlane" version="0.1"><handover/></toolspecific>
  <graphics><position x="300" y="200"/></graphics>
</place>

<!-- in the receiving lane -->
<referencePlace id="order_in" ref="order">
  <name><text>order</text></name>
  <toolspecific tool="de.tudresden.inf.st.pnml.swimlane" version="0.1"><handoverIn/></toolspecific>
  <graphics><position x="300" y="200"/></graphics>
</referencePlace>
```

- The receiving lane is not stored on the handover place. It is the lane that contains the handover input. This avoids redundant data that could contradict itself.
- A handover place SHOULD NOT have an `initialMarking`. If present, it MUST be 0.
- The handover input SHOULD have the same name as its handover place. The editor writes the id `<handover id>_in`.

### 4.5 Arcs

An arc MAY be written in any page of the lane that contains both of its endpoints: the lane page itself or one of its sub-pages. The editor writes it in the lane page. Arc kinds are those of the base editor. An inhibitor arc is marked by a toolspecific of the base editor and always runs from a place to a transition.

## 5. Validity rules

A PNML document is a **valid swimlane net** if it is a valid PNML P/T net and satisfies the rules below. [`validate.py`](validate.py) implements them; rule ids are used in its messages.

| Id | Rule | Formal |
|---|---|---|
| R1 | The net has exactly one `swimlaneNet` toolspecific and exactly one page (the diagram page). | |
| R2 | The diagram page contains only lanes: pages with a `lane` toolspecific. It contains no places, transitions, references or arcs. It contains at least one lane. | partition of *λ* |
| R3 | `lane` toolspecifics occur only on pages directly inside the diagram page. Lanes are flat. | |
| R4 | The `order` values of the lanes are exactly 0 … n−1. | *<* is a total order |
| R5 | Both endpoints of every arc are in the lane that contains the arc. | S5, S2, S3 |
| R6 | Every reference place or reference transition that is not a handover input points to a node in its own lane, and never to a handover place or a handover input. | S3, S5 |
| R7 | Every handover input references a handover place. Every handover place is referenced by exactly one handover input, and that input is in a different lane. | *ρ*, S1 |
| R8 | Arcs at a handover place only end there, coming from a transition (normal arc). Arcs at a handover input only start there, going to a transition (normal or inhibitor arc). | S2, S3 |
| R9 | The initial marking of every handover place is 0. | S4 |
| R10 | Handover places and handover inputs are direct children of a lane page, not of a sub-page. | (layout, see 6.2) |
| R11 | `handover` toolspecifics occur only on `<place>`, `handoverIn` only on `<referencePlace>`. | |

The usual P/T net rules still apply: arcs connect a place and a transition, inhibitor arcs run from a place to a transition, and ids are unique.

## 6. Graphical notation

The graphics are informative: they don't change validity, apart from R10, which exists so the layout below is always possible. The notation here is what the editor (`python app.py --swimlane`) draws.

### 6.1 Lanes

```
┌────┬─────────────────────────────────────────────┐
│ C  │                                             │
│ u  │   ○ ──▶ ▮ ──▶ ◓ order                        │   lane 0
│ s  │                ║                            │
├────┼────────────────╫────────────────────────────┤
│ S  │                ◒ ──▶ ▮                      │   lane 1
│ h  │                                             │
└────┴─────────────────────────────────────────────┘
  header (vertical lane name)
```

- Lanes are full-width bands, stacked in `order` without gaps, each with a header on the left that shows its name vertically. A lane with a `color` is tinted in that color (header stronger, body lighter).
- A node belongs to the lane whose band contains it. Moving a node into another band moves it to that lane, unless that would break a rule; then the move is refused.
- Reordering lanes changes their `order` and redraws all handover pipes. Because handovers may connect any two lanes, reordering never makes a valid net invalid.

### 6.2 Handover glyph

A handover is drawn as **one element** made of three parts:

| Part | Shape | Position |
|---|---|---|
| Handover place (sender half) | half-circle, flat side towards the receiver, showing the token count | on its own lane's border facing the receiving lane |
| Handover input (receiver half) | half-circle, flat side towards the sender, dashed outline (it is a reference) with a small arrow pointing into the receiving lane | on its own lane's border facing the sending lane, at the same x |
| Pipe | a solid double line from one half to the other | straight across all lanes in between. It is drawn over them but isn't part of their content. For neighbouring lanes it has length 0. |

```
neighbouring lanes (0 → 1)    lanes 0 → 2

Customer │ ▮─▶ ◓ order        Customer │ ▮─▶ ◓ order
─────────┼─────┼──────        ─────────┼─────║──────
Shop     │     ◒ ─▶▮          Shop     │     ║          pipe, not part of Shop
                              ─────────┼─────║──────
                              Courier  │     ◒ ─▶▮
```

- Both halves share one x position. Dragging either half moves both along the lane borders. Their y positions follow from the lane bounds.
- In PNML, the `graphics/position` of each half is its centre on the lane border. The `y` values are written for other tools, but the editor recomputes them.
- The name is shown once, next to the sender half.

### 6.3 Other elements

Places, transitions, timed transitions, references, sub-pages and inhibitor arcs look as in the default editor. References that are not handover inputs keep their dashed link to their target, which by R6 is always in the same lane.

## 7. Flattening

To get the plain P/T net *N*:

1. Replace every reference (including handover inputs) by its target. Arcs at a reference become arcs at the target.
2. Drop all pages, lanes and swimlane toolspecifics.

By R5–R9, the result satisfies S1–S5 for *H* = the handover places, with *λ* given by the containing lanes and *ρ* by the lane of each handover input.

## 8. Example

[`examples/OrderProcess.pnml`](examples/OrderProcess.pnml) has three lanes:

| Handover | From | To | Note |
|---|---|---|---|
| `order` | Customer (0) | Shop (1) | neighbours, downwards |
| `shipment` | Shop (1) | Courier (2) | neighbours, downwards |
| `delivery` | Courier (2) | Customer (0) | not neighbours, upwards, the pipe crosses Shop |

`deliver` in the Courier lane is a timed transition, using the toolspecific of the base editor next to the swimlane annotations.

Further examples in the same folder: `RequestResponse.pnml` (a cycle with handovers in both directions), `ProducerConsumer.pnml` (an inhibitor arc from a handover input) and `LoanApplication.pnml` (a sub-page and a reference inside a lane).

## 9. Metamodel

The normative metamodel is [`swimlane.ecore`](swimlane.ecore). It also contains the rules of section 5 as OCL invariants. In the metamodel, lane order is the position in `SwimlaneNet.lanes`, and the handover pair is a pair of opposite references. In PNML these are the `order` attribute and the `ref` attribute.

```mermaid
classDiagram
    direction TB

    class NamedElement {
        <<abstract>>
        id : String
        name : String
    }
    class LaneMember {
        <<abstract>>
        lane() Lane
    }
    class Container {
        <<abstract>>
    }
    class SwimlaneNet {
        orientation : Orientation
    }
    class Lane {
        color : String
        x : int
        y : int
        width : int
        height : int
    }
    class PageElement {
        <<abstract>>
        x : int
        y : int
    }
    class Page {
        width : int
        height : int
    }
    class Node {
        <<abstract>>
    }
    class PlaceNode {
        <<abstract>>
    }
    class TransitionNode {
        <<abstract>>
    }
    class Place {
        initialMarking : int
    }
    class HandoverPlace
    class ReferencePlace
    class HandoverInput
    class Transition {
        kind : TransitionKind
        earliest : int
        latest : int
    }
    class ReferenceTransition
    class Arc {
        kind : ArcKind
    }
    class Orientation {
        <<enumeration>>
        horizontal
    }
    class TransitionKind {
        <<enumeration>>
        discrete
        timed
    }
    class ArcKind {
        <<enumeration>>
        normal
        inhibitor
    }

    NamedElement <|-- SwimlaneNet
    NamedElement <|-- Lane
    NamedElement <|-- PageElement
    NamedElement <|-- Arc
    LaneMember <|-- Container
    LaneMember <|-- PageElement
    LaneMember <|-- Arc
    Container <|-- Lane
    Container <|-- Page
    PageElement <|-- Page
    PageElement <|-- Node
    Node <|-- PlaceNode
    Node <|-- TransitionNode
    PlaceNode <|-- Place
    Place <|-- HandoverPlace
    PlaceNode <|-- ReferencePlace
    PlaceNode <|-- HandoverInput
    TransitionNode <|-- Transition
    TransitionNode <|-- ReferenceTransition

    SwimlaneNet *-- "1..*" Lane : lanes {ordered}
    Container *-- "*" PageElement : elements
    Container *-- "*" Arc : arcs
    Arc --> "1" Node : source
    Arc --> "1" Node : target
    ReferencePlace --> "1" PlaceNode : ref
    ReferenceTransition --> "1" TransitionNode : ref
    HandoverPlace "1" <--> "1" HandoverInput : input / handover
```

`HandoverInput` is a separate class rather than a subclass of `ReferencePlace`. Its target is always a `HandoverPlace`, and the 1:1 opposite pair enforces the "exactly one input" half of R7 by typing alone.

## 10. Versioning

The `version` attribute of every swimlane toolspecific is `0.1`. A reader MUST reject versions with a different major number. It SHOULD accept higher minor versions and ignore unknown attributes in them.
