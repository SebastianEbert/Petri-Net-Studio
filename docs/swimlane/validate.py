#!/usr/bin/env python3
"""Check PNML files against the swimlane net rules R1-R11 (spec.md, section 5).

    python validate.py net.pnml [more.pnml ...] [--schema]

--schema also validates against swimlane.rng (needs lxml).
Exit code 0 if every file is a valid swimlane net, 1 otherwise.
"""
import argparse
import os
import sys
import xml.etree.ElementTree as ET

TOOL = 'de.tudresden.inf.st.pnml.swimlane'
NODE_TAGS = ('place', 'transition', 'referencePlace', 'referenceTransition')
PLACE_TAGS = ('place', 'referencePlace')


def local(tag):
    return tag.rsplit('}', 1)[-1]


def children(el, *tags):
    return [c for c in el if local(c.tag) in tags]


def swimlane_annotations(el):
    """Content elements of this extension's toolspecifics directly on el."""
    out = []
    for ts in children(el, 'toolspecific'):
        if ts.get('tool') == TOOL:
            out.extend(ts)
    return out


def has_annotation(el, name):
    return any(local(a.tag) == name for a in swimlane_annotations(el))


def is_inhibitor(arc):
    return any(ts.get('type') == 'inhibitor' for ts in children(arc, 'toolspecific'))


def initial_marking(place):
    for im in children(place, 'initialMarking'):
        for t in children(im, 'text'):
            try:
                return int((t.text or '0').strip())
            except ValueError:
                return None
    return 0


class Checker:
    def __init__(self, net):
        self.net = net
        self.errors = []
        self.nodes = {}     # id -> element
        self.lane_of = {}   # id of node/arc -> lane id (None if outside every lane)
        self.parent = {}    # id of node -> id of its page
        self.lanes = {}     # lane id -> page element
        self.arcs = []

    def err(self, rule, el_id, msg):
        self.errors.append((rule, el_id, msg))

    def run(self):
        net = self.net
        nets = [a for a in swimlane_annotations(net) if local(a.tag) == 'swimlaneNet']
        if len(nets) != 1:
            self.err('R1', net.get('id'), f'expected exactly one swimlaneNet toolspecific, found {len(nets)}')
        for ts in children(net, 'toolspecific'):
            if ts.get('tool') == TOOL and not (ts.get('version') or '').startswith('0.'):
                self.err('R1', net.get('id'), f'unsupported version {ts.get("version")!r}')
        for a in nets:
            if a.get('orientation') != 'horizontal':
                self.err('R1', net.get('id'), f'orientation must be "horizontal", not {a.get("orientation")!r}')
        pages = children(net, 'page')
        if len(pages) != 1:
            self.err('R1', net.get('id'), f'expected exactly one diagram page, found {len(pages)}')
        for diagram in pages:
            self.check_diagram(diagram)
        self.check_lane_order()
        self.check_references()
        self.check_arcs()
        self.check_handovers()
        return self.errors

    # ---------- structure ----------

    def check_diagram(self, diagram):
        for c in diagram:
            tag = local(c.tag)
            if tag == 'page' and has_annotation(c, 'lane'):
                self.lanes[c.get('id')] = c
                self.walk(c, c.get('id'), is_lane=True)
            elif tag == 'page':
                self.err('R2', c.get('id'), 'page directly in the diagram page is not a lane (no lane toolspecific)')
                self.walk(c, None, is_lane=False)
            elif tag in NODE_TAGS or tag == 'arc':
                self.err('R2', c.get('id'), f'{tag} directly in the diagram page, outside every lane')
                self.register(c, diagram.get('id'), None)
        if not self.lanes:
            self.err('R2', diagram.get('id'), 'the diagram page contains no lane')
        self.check_misplaced_annotations(diagram, depth=0)

    def walk(self, page, lane_id, is_lane):
        for c in page:
            tag = local(c.tag)
            if tag == 'page':
                self.walk(c, lane_id, is_lane=False)
            elif tag in NODE_TAGS or tag == 'arc':
                self.register(c, page.get('id'), lane_id)
                if not is_lane and (has_annotation(c, 'handover') or has_annotation(c, 'handoverIn')):
                    self.err('R10', c.get('id'), 'handover elements must be direct children of a lane, not of a sub-page')

    def register(self, el, page_id, lane_id):
        el_id = el.get('id')
        if local(el.tag) == 'arc':
            self.arcs.append(el)
        else:
            self.nodes[el_id] = el
            self.parent[el_id] = page_id
        self.lane_of[el_id] = lane_id

    def check_misplaced_annotations(self, el, depth):
        """R3 and R11: annotations only on the element kinds and levels they belong to."""
        for c in el:
            tag = local(c.tag)
            if tag == 'toolspecific':
                continue
            for a in swimlane_annotations(c):
                kind = local(a.tag)
                if kind == 'lane' and not (tag == 'page' and depth == 0):
                    self.err('R3', c.get('id'), 'lane toolspecific only on pages directly in the diagram page')
                elif kind == 'handover' and tag != 'place':
                    self.err('R11', c.get('id'), f'handover toolspecific on <{tag}>, allowed only on <place>')
                elif kind == 'handoverIn' and tag != 'referencePlace':
                    self.err('R11', c.get('id'), f'handoverIn toolspecific on <{tag}>, allowed only on <referencePlace>')
                elif kind == 'swimlaneNet':
                    self.err('R11', c.get('id'), 'swimlaneNet toolspecific only on <net>')
            self.check_misplaced_annotations(c, depth + 1)

    def check_lane_order(self):
        orders = {}
        for lane_id, page in self.lanes.items():
            raw = next((a.get('order') for a in swimlane_annotations(page) if local(a.tag) == 'lane'), None)
            try:
                orders[lane_id] = int(raw)
            except (TypeError, ValueError):
                self.err('R4', lane_id, f'lane order {raw!r} is not an integer')
        values = sorted(orders.values())
        if values != list(range(len(self.lanes))):
            self.err('R4', None, f'lane orders must be exactly 0..{len(self.lanes) - 1}, found {values}')

    # ---------- references, arcs, handovers ----------

    def is_handover(self, node_id):
        n = self.nodes.get(node_id)
        return n is not None and local(n.tag) == 'place' and has_annotation(n, 'handover')

    def is_handover_in(self, node_id):
        n = self.nodes.get(node_id)
        return n is not None and local(n.tag) == 'referencePlace' and has_annotation(n, 'handoverIn')

    def check_references(self):
        for node_id, n in self.nodes.items():
            tag = local(n.tag)
            if tag not in ('referencePlace', 'referenceTransition') or self.is_handover_in(node_id):
                continue
            ref = n.get('ref')
            target = self.nodes.get(ref)
            if target is None:
                self.err('PNML', node_id, f'reference to unknown node {ref!r}')
                continue
            wanted = PLACE_TAGS if tag == 'referencePlace' else ('transition', 'referenceTransition')
            if local(target.tag) not in wanted:
                self.err('PNML', node_id, f'{tag} points to a <{local(target.tag)}>')
            if self.is_handover(ref) or self.is_handover_in(ref):
                self.err('R6', node_id, f'ordinary reference to handover element {ref!r}; only its handover input may reference it')
            elif self.lane_of.get(ref) != self.lane_of.get(node_id):
                self.err('R6', node_id, f'reference into another lane ({self.lane_of.get(ref)!r}); use a handover to cross lanes')

    def check_arcs(self):
        for arc in self.arcs:
            arc_id, src, dst = arc.get('id'), arc.get('source'), arc.get('target')
            s, d = self.nodes.get(src), self.nodes.get(dst)
            if s is None or d is None:
                self.err('PNML', arc_id, f'arc endpoint {src if s is None else dst!r} does not exist')
                continue
            if (local(s.tag) in PLACE_TAGS) == (local(d.tag) in PLACE_TAGS):
                self.err('PNML', arc_id, f'arc connects {local(s.tag)} to {local(d.tag)} (must be place-transition)')
            if is_inhibitor(arc) and local(s.tag) not in PLACE_TAGS:
                self.err('PNML', arc_id, 'inhibitor arc must start at a place')
            lane = self.lane_of.get(arc_id)
            if not (self.lane_of.get(src) == lane == self.lane_of.get(dst)):
                self.err('R5', arc_id, f'arc in lane {lane!r} connects {src!r} (lane {self.lane_of.get(src)!r}) '
                                       f'and {dst!r} (lane {self.lane_of.get(dst)!r})')
            if self.is_handover(src):
                self.err('R8', arc_id, f'arc leaves handover place {src!r}; only its handover input may be consumed from')
            if self.is_handover(dst) and is_inhibitor(arc):
                self.err('R8', arc_id, f'inhibitor arc at handover place {dst!r}')
            if self.is_handover_in(dst):
                self.err('R8', arc_id, f'arc into handover input {dst!r}; only the sending lane produces into a handover')

    def check_handovers(self):
        inputs = {}
        for node_id in self.nodes:
            if self.is_handover_in(node_id):
                ref = self.nodes[node_id].get('ref')
                if not self.is_handover(ref):
                    self.err('R7', node_id, f'handover input references {ref!r}, which is not a handover place')
                else:
                    inputs.setdefault(ref, []).append(node_id)
        for node_id in self.nodes:
            if not self.is_handover(node_id):
                continue
            ins = inputs.get(node_id, [])
            if len(ins) != 1:
                self.err('R7', node_id, f'handover place needs exactly one handover input, has {len(ins)}')
            for i in ins:
                if self.lane_of.get(i) == self.lane_of.get(node_id):
                    self.err('R7', i, f'handover input is in the sending lane {self.lane_of.get(i)!r}')
            if initial_marking(self.nodes[node_id]) != 0:
                self.err('R9', node_id, 'handover place must start with 0 tokens')


def check_file(path, schema=False):
    errors = []
    if schema:
        try:
            from lxml import etree
        except ImportError:
            return [('SCHEMA', None, 'lxml is not installed, cannot use --schema')]
        rng = etree.RelaxNG(etree.parse(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'swimlane.rng')))
        if not rng.validate(etree.parse(path)):
            errors += [('SCHEMA', None, f'line {e.line}: {e.message}') for e in rng.error_log]
    root = ET.parse(path).getroot()
    nets = [n for n in root if local(n.tag) == 'net']
    if not nets:
        errors.append(('PNML', None, 'no <net> element'))
    for net in nets:
        errors += Checker(net).run()
    return errors


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('files', nargs='+')
    ap.add_argument('--schema', action='store_true', help='also validate against swimlane.rng (needs lxml)')
    args = ap.parse_args()
    ok = True
    for path in args.files:
        errors = check_file(path, args.schema)
        if errors:
            ok = False
            print(f'{path}: {len(errors)} problem(s)')
            for rule, el_id, msg in errors:
                print(f'  [{rule}] {el_id or "-"}: {msg}')
        else:
            print(f'{path}: valid swimlane net')
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
