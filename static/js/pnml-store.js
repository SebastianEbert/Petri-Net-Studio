// Remembers where the open net lives so Save (button or Ctrl+S) overwrites it
// without a dialog. Used by editor.js and dineros.js. Order of preference:
//  1. a file in the server's models folder (opened via ?model=/models/x.pnml,
//     or saved there before): PUT it back to the server
//  2. a File System Access handle (Chromium: Open, or the first Save): write in place
//  3. no handle yet, Chromium: ask once with the save picker, then 2.
//  4. other browsers: save into the server's models folder under the opened file's
//     name (or the net's title for a new net), without asking, then 1.
//  5. no server folder either: browser download
const PnmlStore = (() => {
    const PNML_TYPES = [{ description: 'PNML Files', accept: { 'application/xml': ['.pnml', '.xml'] } }];
    let handle = null, serverPath = null, openedName = null;
    let serverDir; // undefined until asked; null when the server has no models folder

    async function getServerDir() {
        if (serverDir === undefined) {
            try { const r = await fetch('/api/storage'); serverDir = r.ok ? (await r.json()).dir : null; }
            catch (e) { serverDir = null; }
        }
        return serverDir;
    }

    async function putToServer(path, xml) {
        const r = await fetch(path, { method: 'PUT', headers: { 'Content-Type': 'application/xml' }, body: xml });
        if (!r.ok) throw new Error(`server answered ${r.status} ${await r.text()}`);
    }

    function forget() { handle = null; serverPath = null; openedName = null; }

    // Open: picker with a handle where the browser has one, else the <input type=file>.
    async function open(fileInput, onFile) {
        if (window.showOpenFilePicker) {
            try {
                const [h] = await window.showOpenFilePicker({ types: PNML_TYPES });
                forget(); handle = h; onFile(await h.getFile());
            } catch (err) { console.error('Open cancelled:', err); }
        } else { fileInput.click(); }
    }

    // For the <input type=file> fallback: only the name is known, not the folder.
    function openedFromInput(file) { forget(); openedName = file.name; }

    // For nets fetched from the server, e.g. ?model=/models/x.pnml
    function openedFromUrl(url) {
        forget();
        const path = new URL(url, window.location.href);
        if (path.origin === window.location.origin && path.pathname.startsWith('/models/')) serverPath = path.pathname;
    }

    // Returns a message for a toast, or null when the user cancelled.
    async function save(xml, modelName) {
        if (serverPath) { await putToServer(serverPath, xml); return `Saved to ${decodeURIComponent(serverPath.slice('/models/'.length))}`; }
        if (!handle && window.showSaveFilePicker) {
            try { handle = await window.showSaveFilePicker({ suggestedName: openedName || modelName + '.pnml', types: PNML_TYPES }); }
            catch (err) { console.error('Save cancelled:', err); return null; }
        }
        if (handle) {
            const w = await handle.createWritable(); await w.write(xml); await w.close();
            return `Saved to ${handle.name}`;
        }
        const dir = await getServerDir();
        if (dir) {
            // No dialog: keep the opened file's name, or name a new net after its title.
            let name = openedName || modelName + '.pnml';
            if (!/\.pnml$/i.test(name)) name = name.replace(/\.xml$/i, '') + '.pnml';
            const path = '/models/' + name.split('/').map(encodeURIComponent).join('/');
            await putToServer(path, xml); serverPath = path;
            return `Saved to ${dir}/${name}`;
        }
        const url = URL.createObjectURL(new Blob([xml], { type: 'text/xml' }));
        const a = document.createElement('a'); a.href = url; a.download = openedName || `${modelName}.pnml`;
        document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
        return 'Downloaded PNML (start the server with --models <folder> to save in place)';
    }

    return { open, openedFromInput, openedFromUrl, save, forget };
})();
