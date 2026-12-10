import React, { useMemo, useState } from 'react';
import {
  Box,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileJson,
  Grid,
  Layers,
  List,
  Lock,
  Move,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Ruler,
  Search,
  Trash2,
  Undo2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  INTERIOR_PALETTE,
  InteriorCategory,
  InteriorEditorSnapshot,
  InteriorFloor,
  StairDirection,
} from '../tsukimidai/nobitaHouse/interiorEditorTypes';
import { InteriorEditorController } from '../tsukimidai/nobitaHouse/interiorEditorController';

interface InteriorEditorUIProps {
  controller: InteriorEditorController;
  snapshot: InteriorEditorSnapshot;
  onPlayHere: () => void;
}

const CATEGORY_LABELS: Record<InteriorCategory | 'all', string> = {
  all: 'All',
  stairs: 'Stairs',
  furniture: 'Furniture',
  walls: 'Walls',
  floors: 'Floors',
  doors_windows: 'Doors/Win',
  props: 'Props',
};

const STAIR_DIRECTIONS: Array<{ dir: StairDirection; label: string }> = [
  { dir: '+z', label: 'Back (+Z)' },
  { dir: '-z', label: 'Front (-Z)' },
  { dir: '+x', label: 'Right (+X)' },
  { dir: '-x', label: 'Left (-X)' },
];

export const InteriorEditorUI: React.FC<InteriorEditorUIProps> = ({
  controller,
  snapshot,
  onPlayHere,
}) => {
  const [leftDrawer, setLeftDrawer] = useState<'none' | 'add' | 'items'>('none');
  const [itemFilterCat, setItemFilterCat] = useState<InteriorCategory | 'all'>('all');
  const [itemSearch, setItemSearch] = useState('');
  const [jsonModalOpen, setJsonModalOpen] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [jsonStatus, setJsonStatus] = useState<string | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);

  const selected = snapshot.selectedItem;
  const stepSize = snapshot.gridSnap > 0 ? snapshot.gridSnap : 0.1;

  const filteredItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return snapshot.items.filter((it) => {
      if (itemFilterCat !== 'all' && it.category !== itemFilterCat) return false;
      if (q && !it.name.toLowerCase().includes(q) && !it.id.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [snapshot.items, itemFilterCat, itemSearch]);

  const stopProp = (e: React.PointerEvent | React.MouseEvent | React.TouchEvent | React.WheelEvent) => {
    e.stopPropagation();
  };

  const openJsonModal = () => {
    setJsonText(controller.exportJson());
    setJsonStatus(null);
    setConfirmResetAll(false);
    setJsonModalOpen(true);
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(jsonText);
      setJsonStatus('Copied layout JSON to clipboard!');
    } catch {
      setJsonStatus('Select text and copy manually.');
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nobita_house_interior.json';
    a.click();
    URL.revokeObjectURL(url);
    setJsonStatus('Downloaded nobita_house_interior.json');
  };

  const handleImportJson = () => {
    const res = controller.importJson(jsonText);
    if (res.ok) {
      setJsonStatus('Imported successfully!');
      setJsonModalOpen(false);
    } else {
      setJsonStatus(`Error: ${res.error ?? 'Invalid JSON'}`);
    }
  };

  const rotDeg = selected
    ? Math.round((((selected.transform.rotY * 180) / Math.PI) % 360 + 360) % 360)
    : 0;

  return (
    <div className="pointer-events-none fixed inset-0 z-30 select-none text-[#2b2622]">
      {/* =====================================================================
          TOP COMPACT TOOLBAR
      ===================================================================== */}
      <div
        onPointerDown={stopProp}
        onWheel={stopProp}
        style={{
          top: 'max(8px, env(safe-area-inset-top))',
          left: 'max(8px, env(safe-area-inset-left))',
          right: 'max(8px, env(safe-area-inset-right))',
        }}
        className="pointer-events-auto fixed z-30 flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
      >
        {/* Floor Cutaway Selector */}
        <div className="flex items-center rounded-xl bg-[#faf6ec] border-2 border-[#2b2622] shadow-[2px_2px_0_#2b2622] p-0.5 shrink-0">
          <span className="px-1.5 text-[10px] font-black uppercase text-[#6e5c47] hidden sm:inline">
            Floor
          </span>
          {(['1F', '2F', 'All'] as InteriorFloor[]).map((fl) => (
            <button
              key={fl}
              type="button"
              onClick={() => controller.setFloorView(fl)}
              className={`px-2 py-1 rounded-lg text-[11px] font-black cursor-pointer transition-colors ${
                snapshot.floorView === fl
                  ? 'bg-[#f2c844] text-[#2b2622] border border-[#2b2622]'
                  : 'text-[#2b2622]/75 hover:bg-[#efe8d8]'
              }`}
            >
              {fl}
            </button>
          ))}
        </div>

        {/* Quick Select Stairs Button */}
        <button
          type="button"
          onClick={() => {
            controller.selectItem('stairs_main', true);
            setInspectorCollapsed(false);
          }}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border-2 border-[#2b2622] text-[11px] font-black shadow-[2px_2px_0_#2b2622] shrink-0 cursor-pointer ${
            selected?.isStairs
              ? 'bg-[#d8604b] text-white'
              : 'bg-[#faf6ec] hover:bg-[#f2c844] text-[#2b2622]'
          }`}
          title="Select & Resize Main Staircase"
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Stairs</span>
        </button>

        {/* Camera Orbit / Top-Down Toggle */}
        <button
          type="button"
          onClick={() =>
            controller.setCameraMode(snapshot.cameraMode === 'orbit' ? 'top' : 'orbit')
          }
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border-2 border-[#2b2622] text-[11px] font-black shadow-[2px_2px_0_#2b2622] shrink-0 cursor-pointer ${
            snapshot.cameraMode === 'top'
              ? 'bg-[#4a6fa5] text-white'
              : 'bg-[#faf6ec] hover:bg-[#efe8d8]'
          }`}
          title="Switch 3D Orbit / Top Floorplan Camera"
        >
          <Move className="w-3.5 h-3.5" />
          <span>{snapshot.cameraMode === 'top' ? 'Top' : '3D'}</span>
        </button>

        {/* Grid Snap */}
        <button
          type="button"
          onClick={() => controller.cycleGridSnap()}
          className="flex items-center gap-1 px-2 py-1.5 rounded-xl bg-[#faf6ec] hover:bg-[#efe8d8] border-2 border-[#2b2622] text-[11px] font-black shadow-[2px_2px_0_#2b2622] shrink-0 cursor-pointer"
          title="Cycle Grid Snap Step"
        >
          <Grid className="w-3.5 h-3.5" />
          <span>{snapshot.gridSnap === 0 ? 'Free' : `${Math.round(snapshot.gridSnap * 100)}cm`}</span>
        </button>

        {/* Add Palette Toggle */}
        <button
          type="button"
          onClick={() => setLeftDrawer((d) => (d === 'add' ? 'none' : 'add'))}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border-2 border-[#2b2622] text-[11px] font-black shadow-[2px_2px_0_#2b2622] shrink-0 cursor-pointer ${
            leftDrawer === 'add'
              ? 'bg-[#2b2622] text-[#f2c844]'
              : 'bg-[#faf6ec] hover:bg-[#efe8d8]'
          }`}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add</span>
        </button>

        {/* Items Browser Toggle */}
        <button
          type="button"
          onClick={() => setLeftDrawer((d) => (d === 'items' ? 'none' : 'items'))}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border-2 border-[#2b2622] text-[11px] font-black shadow-[2px_2px_0_#2b2622] shrink-0 cursor-pointer ${
            leftDrawer === 'items'
              ? 'bg-[#2b2622] text-[#f2c844]'
              : 'bg-[#faf6ec] hover:bg-[#efe8d8]'
          }`}
        >
          <List className="w-3.5 h-3.5" />
          <span>Items</span>
        </button>

        {/* Undo / Redo */}
        <div className="flex items-center rounded-xl bg-[#faf6ec] border-2 border-[#2b2622] shadow-[2px_2px_0_#2b2622] p-0.5 shrink-0">
          <button
            type="button"
            disabled={!snapshot.canUndo}
            onClick={() => controller.undo()}
            className="p-1.5 rounded-lg hover:bg-[#efe8d8] disabled:opacity-35 cursor-pointer"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!snapshot.canRedo}
            onClick={() => controller.redo()}
            className="p-1.5 rounded-lg hover:bg-[#efe8d8] disabled:opacity-35 cursor-pointer"
            title="Redo (Ctrl+Y)"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Colliders Wireframe Preview */}
        <button
          type="button"
          onClick={() => controller.setShowColliders(!snapshot.showColliders)}
          className={`flex items-center gap-1 px-2 py-1.5 rounded-xl border-2 border-[#2b2622] text-[11px] font-black shadow-[2px_2px_0_#2b2622] shrink-0 cursor-pointer ${
            snapshot.showColliders
              ? 'bg-[#c94a38] text-white'
              : 'bg-[#faf6ec] hover:bg-[#efe8d8]'
          }`}
          title="Toggle Collision Wireframes"
        >
          <Box className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Colliders</span>
        </button>

        {/* JSON Save / Reset */}
        <button
          type="button"
          onClick={openJsonModal}
          className="flex items-center gap-1 px-2 py-1.5 rounded-xl bg-[#faf6ec] hover:bg-[#efe8d8] border-2 border-[#2b2622] text-[11px] font-black shadow-[2px_2px_0_#2b2622] shrink-0 cursor-pointer"
          title="Export / Import JSON or Reset House"
        >
          <FileJson className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Save/Reset</span>
        </button>

        <div className="flex-1 min-w-[4px]" />

        {/* Play Inside House Button */}
        <button
          type="button"
          onClick={onPlayHere}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#5aa86e] hover:bg-[#66b87b] border-2 border-[#2b2622] text-white text-xs font-black shadow-[2px_2px_0_#2b2622] shrink-0 cursor-pointer active:translate-y-0.5"
        >
          <Play className="w-3.5 h-3.5 fill-white" />
          <span>Play</span>
        </button>
      </div>

      {/* =====================================================================
          STATUS TOAST (Bottom-Center)
      ===================================================================== */}
      {snapshot.statusMessage && (
        <div
          style={{ bottom: 'max(10px, env(safe-area-inset-bottom))' }}
          className="pointer-events-none fixed left-1/2 -translate-x-1/2 z-30 max-w-[340px] px-3 py-1 rounded-lg bg-[#2b2622]/90 text-[#faf6ec] border border-[#f2c844] text-[11px] font-bold text-center shadow-md"
        >
          {snapshot.statusMessage}
        </div>
      )}

      {/* =====================================================================
          LEFT DRAWER: ADD PALETTE OR ALL ITEMS BROWSER
      ===================================================================== */}
      {leftDrawer !== 'none' && (
        <div
          onPointerDown={stopProp}
          onWheel={stopProp}
          style={{
            top: 'max(54px, calc(env(safe-area-inset-top) + 46px))',
            left: 'max(8px, env(safe-area-inset-left))',
            bottom: 'max(10px, env(safe-area-inset-bottom))',
          }}
          className="pointer-events-auto fixed z-30 w-[238px] max-w-[68vw] flex flex-col rounded-2xl bg-[#faf6ec]/96 border-2 border-[#2b2622] shadow-[4px_4px_0_#2b2622] overflow-hidden"
        >
          <div className="flex items-center justify-between px-3 py-2 bg-[#f2c844] border-b-2 border-[#2b2622]">
            <span className="text-xs font-black uppercase tracking-wide">
              {leftDrawer === 'add' ? `Add Item (${snapshot.floorView === '2F' ? '2F' : '1F'})` : `House Items (${filteredItems.length})`}
            </span>
            <button
              type="button"
              onClick={() => setLeftDrawer('none')}
              className="p-0.5 rounded hover:bg-[#2b2622]/15 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {leftDrawer === 'add' ? (
            <div className="p-2 overflow-y-auto grid grid-cols-2 gap-1.5">
              {INTERIOR_PALETTE.map((item) => (
                <button
                  key={item.kind}
                  type="button"
                  onClick={() => {
                    controller.spawnItem(item.kind);
                    setInspectorCollapsed(false);
                  }}
                  className="flex flex-col items-start gap-1 p-2 rounded-xl bg-[#efe8d8] hover:bg-[#f2c844] border border-[#2b2622]/30 text-left cursor-pointer active:scale-95 transition-transform"
                >
                  <span
                    style={{ backgroundColor: item.color }}
                    className="w-5 h-5 rounded-md border border-[#2b2622]/50"
                  />
                  <span className="text-[11px] font-extrabold leading-tight">{item.name}</span>
                  <span className="text-[9px] font-bold uppercase opacity-60">{item.category}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-col flex-1 min-h-0">
              <div className="p-2 space-y-1.5 border-b border-[#2b2622]/15">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 opacity-50" />
                  <input
                    type="text"
                    value={itemSearch}
                    onChange={(e) => setItemSearch(e.target.value)}
                    placeholder="Search walls, stairs, desk..."
                    className="w-full pl-7 pr-2 py-1 rounded-lg bg-white border border-[#2b2622]/35 text-[11px] font-bold outline-none focus:border-[#4a6fa5]"
                  />
                </div>
                <div className="flex flex-wrap gap-1">
                  {(['all', 'stairs', 'furniture', 'walls', 'floors', 'doors_windows', 'props'] as Array<
                    InteriorCategory | 'all'
                  >).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setItemFilterCat(cat)}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-black cursor-pointer ${
                        itemFilterCat === cat
                          ? 'bg-[#2b2622] text-[#f2c844]'
                          : 'bg-[#efe8d8] hover:bg-[#e3d9c1]'
                      }`}
                    >
                      {CATEGORY_LABELS[cat]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
                {filteredItems.map((it) => {
                  const isSel = it.id === snapshot.selectedId;
                  return (
                    <div
                      key={it.id}
                      className={`flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] ${
                        isSel
                          ? 'bg-[#f2c844] border-[#2b2622] font-black'
                          : 'bg-[#efe8d8]/80 hover:bg-[#efe8d8] border-[#2b2622]/15 font-bold'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          controller.selectItem(it.id, true);
                          setInspectorCollapsed(false);
                        }}
                        className="flex-1 text-left truncate cursor-pointer"
                      >
                        <span className="inline-block mr-1 px-1 rounded bg-[#2b2622]/15 text-[9px] font-mono">
                          {it.floor}
                        </span>
                        <span className={!it.transform.visible ? 'line-through opacity-50' : ''}>
                          {it.name}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => controller.toggleItemVisibility(it.id)}
                        className="p-1 rounded hover:bg-[#2b2622]/15 cursor-pointer"
                        title={it.transform.visible ? 'Hide Item' : 'Show Item'}
                      >
                        {it.transform.visible ? (
                          <Eye className="w-3.5 h-3.5" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5 opacity-50" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          RIGHT INSPECTOR PANEL (STAIRS + TRANSFORM + SIZE + ROTATION)
      ===================================================================== */}
      {selected && (
        <div
          onPointerDown={stopProp}
          onWheel={stopProp}
          style={{
            top: 'max(54px, calc(env(safe-area-inset-top) + 46px))',
            right: 'max(8px, env(safe-area-inset-right))',
            maxHeight: 'calc(100dvh - 68px)',
          }}
          className="pointer-events-auto fixed z-30 w-[264px] max-w-[76vw] flex flex-col rounded-2xl bg-[#faf6ec]/96 border-2 border-[#2b2622] shadow-[4px_4px_0_#2b2622] overflow-hidden"
        >
          {/* Inspector Header */}
          <div className="px-2.5 py-2 bg-[#f2c844] border-b-2 border-[#2b2622] flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={() => setInspectorCollapsed((c) => !c)}
              className="flex-1 text-left min-w-0 cursor-pointer"
            >
              <div className="text-[9px] font-black uppercase tracking-wider text-[#2b2622]/75">
                {selected.floor} · {CATEGORY_LABELS[selected.category]}
              </div>
              <div className="text-xs font-black truncate">{selected.name}</div>
            </button>
            <div className="flex items-center gap-1 shrink-0">
              {!selected.isStairs && (
                <button
                  type="button"
                  onClick={() => controller.duplicateSelected()}
                  className="p-1 rounded-lg bg-[#faf6ec] hover:bg-[#efe8d8] border border-[#2b2622] cursor-pointer"
                  title="Duplicate"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => controller.resetSelected()}
                className="p-1 rounded-lg bg-[#faf6ec] hover:bg-[#efe8d8] border border-[#2b2622] cursor-pointer"
                title="Reset to Default"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => controller.deleteOrHideSelected()}
                className="p-1 rounded-lg bg-[#c94a38] hover:bg-[#d95745] text-white border border-[#2b2622] cursor-pointer"
                title={selected.isCustom ? 'Delete Item' : 'Hide Item'}
              >
                {selected.isCustom ? <Trash2 className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => controller.clearSelection()}
                className="p-1 rounded-lg hover:bg-[#2b2622]/15 cursor-pointer"
                title="Deselect"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {!inspectorCollapsed && (
            <div className="p-2.5 space-y-2.5 overflow-y-auto text-[11px]">
              {/* =============================================================
                  PARAMETRIC STAIRCASE EDITOR (WIDTH, LENGTH, STEPS, HEIGHT, DIR)
              ============================================================= */}
              {selected.isStairs ? (
                <div className="space-y-2.5">
                  <div>
                    <div className="text-[10px] font-black uppercase text-[#6e5c47] mb-1">
                      Climb Direction
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {STAIR_DIRECTIONS.map((sd) => (
                        <button
                          key={sd.dir}
                          type="button"
                          onClick={() => controller.updateStairs({ direction: sd.dir })}
                          className={`px-2 py-1 rounded-lg border font-black text-[10px] cursor-pointer ${
                            snapshot.stairs.direction === sd.dir
                              ? 'bg-[#2b2622] text-[#f2c844] border-[#2b2622]'
                              : 'bg-[#efe8d8] hover:bg-[#e5dbc4] border-[#2b2622]/25'
                          }`}
                        >
                          {sd.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Position X / Z */}
                  <div className="space-y-1">
                    <div className="text-[10px] font-black uppercase text-[#6e5c47]">
                      Stairs Position (or Drag on 3D Floor)
                    </div>
                    {(
                      [
                        ['X', 'x', snapshot.stairs.x],
                        ['Z', 'z', snapshot.stairs.z],
                      ] as const
                    ).map(([label, key, val]) => (
                      <div key={key} className="flex items-center justify-between gap-1.5">
                        <span className="font-black w-14">{label}</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              controller.updateStairs({ [key]: +(val - stepSize).toFixed(2) })
                            }
                            className="w-6 h-6 rounded bg-[#efe8d8] hover:bg-[#f2c844] border border-[#2b2622]/40 font-black cursor-pointer"
                          >
                            -
                          </button>
                          <span className="w-12 text-center font-mono font-bold">
                            {val.toFixed(2)}m
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              controller.updateStairs({ [key]: +(val + stepSize).toFixed(2) })
                            }
                            className="w-6 h-6 rounded bg-[#efe8d8] hover:bg-[#f2c844] border border-[#2b2622]/40 font-black cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Parametric Stair Size Sliders */}
                  <div className="space-y-2 pt-1 border-t border-[#2b2622]/15">
                    <div className="text-[10px] font-black uppercase text-[#6e5c47] flex items-center gap-1">
                      <Ruler className="w-3 h-3" /> Stair Size & Steps
                    </div>

                    {/* Width */}
                    <div>
                      <div className="flex justify-between font-bold mb-0.5">
                        <span>Width</span>
                        <span className="font-mono">{snapshot.stairs.width.toFixed(2)} m</span>
                      </div>
                      <input
                        type="range"
                        min={0.65}
                        max={3.0}
                        step={0.05}
                        value={snapshot.stairs.width}
                        onPointerDown={() => controller.beginContinuousEdit()}
                        onPointerUp={() => controller.endContinuousEdit()}
                        onChange={(e) =>
                          controller.updateStairs({ width: parseFloat(e.target.value) }, false)
                        }
                        className="w-full accent-[#d8604b]"
                      />
                    </div>

                    {/* Length */}
                    <div>
                      <div className="flex justify-between font-bold mb-0.5">
                        <span>Length (Run)</span>
                        <span className="font-mono">{snapshot.stairs.length.toFixed(2)} m</span>
                      </div>
                      <input
                        type="range"
                        min={1.8}
                        max={6.4}
                        step={0.1}
                        value={snapshot.stairs.length}
                        onPointerDown={() => controller.beginContinuousEdit()}
                        onPointerUp={() => controller.endContinuousEdit()}
                        onChange={(e) =>
                          controller.updateStairs({ length: parseFloat(e.target.value) }, false)
                        }
                        className="w-full accent-[#d8604b]"
                      />
                    </div>

                    {/* Steps */}
                    <div>
                      <div className="flex justify-between font-bold mb-0.5">
                        <span>Step Count</span>
                        <span className="font-mono">{snapshot.stairs.steps} steps</span>
                      </div>
                      <input
                        type="range"
                        min={6}
                        max={26}
                        step={1}
                        value={snapshot.stairs.steps}
                        onPointerDown={() => controller.beginContinuousEdit()}
                        onPointerUp={() => controller.endContinuousEdit()}
                        onChange={(e) =>
                          controller.updateStairs({ steps: parseInt(e.target.value, 10) }, false)
                        }
                        className="w-full accent-[#d8604b]"
                      />
                    </div>

                    {/* Bottom & Top Height */}
                    <div>
                      <div className="flex justify-between font-bold mb-0.5">
                        <span>Bottom Y</span>
                        <span className="font-mono">{snapshot.stairs.bottomY.toFixed(2)} m</span>
                      </div>
                      <input
                        type="range"
                        min={-0.1}
                        max={1.2}
                        step={0.05}
                        value={snapshot.stairs.bottomY}
                        onPointerDown={() => controller.beginContinuousEdit()}
                        onPointerUp={() => controller.endContinuousEdit()}
                        onChange={(e) =>
                          controller.updateStairs({ bottomY: parseFloat(e.target.value) }, false)
                        }
                        className="w-full accent-[#4a6fa5]"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between font-bold mb-0.5">
                        <span>Top Y (2F Height)</span>
                        <span className="font-mono">{snapshot.stairs.topY.toFixed(2)} m</span>
                      </div>
                      <input
                        type="range"
                        min={1.8}
                        max={4.8}
                        step={0.05}
                        value={snapshot.stairs.topY}
                        onPointerDown={() => controller.beginContinuousEdit()}
                        onPointerUp={() => controller.endContinuousEdit()}
                        onChange={(e) =>
                          controller.updateStairs({ topY: parseFloat(e.target.value) }, false)
                        }
                        className="w-full accent-[#4a6fa5]"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                /* =============================================================
                   STANDARD OBJECT POSITION, SIZE (W/H/D), AND ROTATION EDITOR
                ============================================================= */
                <div className="space-y-2.5">
                  {/* Position Controls */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase text-[#6e5c47]">
                        Position (Drag on Floor)
                      </span>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => controller.updateSelectedTransform({ y: 0.25 })}
                          className="px-1.5 py-0.5 rounded bg-[#efe8d8] hover:bg-[#f2c844] border border-[#2b2622]/30 text-[9px] font-black cursor-pointer"
                          title="Place on 1F Floor"
                        >
                          1F Y
                        </button>
                        <button
                          type="button"
                          onClick={() => controller.updateSelectedTransform({ y: 3.35 })}
                          className="px-1.5 py-0.5 rounded bg-[#efe8d8] hover:bg-[#f2c844] border border-[#2b2622]/30 text-[9px] font-black cursor-pointer"
                          title="Place on 2F Floor"
                        >
                          2F Y
                        </button>
                      </div>
                    </div>

                    {(
                      [
                        ['X', selected.transform.x, [-stepSize, 0, 0], [stepSize, 0, 0]],
                        ['Y', selected.transform.y, [0, -stepSize, 0], [0, stepSize, 0]],
                        ['Z', selected.transform.z, [0, 0, -stepSize], [0, 0, stepSize]],
                      ] as Array<[string, number, [number, number, number], [number, number, number]]>
                    ).map(([axis, val, neg, pos]) => (
                      <div key={axis} className="flex items-center justify-between gap-1.5">
                        <span className="font-black w-8">{axis}</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => controller.nudgeSelected(neg[0], neg[1], neg[2])}
                            className="w-7 h-6 rounded bg-[#efe8d8] hover:bg-[#f2c844] border border-[#2b2622]/40 font-black cursor-pointer"
                          >
                            -
                          </button>
                          <span className="w-14 text-center font-mono font-bold">
                            {val.toFixed(2)}m
                          </span>
                          <button
                            type="button"
                            onClick={() => controller.nudgeSelected(pos[0], pos[1], pos[2])}
                            className="w-7 h-6 rounded bg-[#efe8d8] hover:bg-[#f2c844] border border-[#2b2622]/40 font-black cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Size / Scale Controls */}
                  <div className="space-y-1.5 pt-1.5 border-t border-[#2b2622]/15">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase text-[#6e5c47] flex items-center gap-1">
                        <Ruler className="w-3 h-3" /> Size / Scale
                      </span>
                      <button
                        type="button"
                        onClick={() => controller.setLockProportions(!snapshot.lockProportions)}
                        className={`flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9px] font-black cursor-pointer ${
                          snapshot.lockProportions
                            ? 'bg-[#2b2622] text-[#f2c844] border-[#2b2622]'
                            : 'bg-[#efe8d8] border-[#2b2622]/30'
                        }`}
                      >
                        {snapshot.lockProportions ? (
                          <Lock className="w-2.5 h-2.5" />
                        ) : (
                          <Unlock className="w-2.5 h-2.5" />
                        )}
                        <span>Lock</span>
                      </button>
                    </div>

                    {(
                      [
                        ['Width (X)', 'x', selected.transform.scaleX, selected.baseSize.w],
                        ['Height (Y)', 'y', selected.transform.scaleY, selected.baseSize.h],
                        ['Depth (Z)', 'z', selected.transform.scaleZ, selected.baseSize.d],
                      ] as Array<[string, 'x' | 'y' | 'z', number, number]>
                    ).map(([label, axis, sc, baseM]) => {
                      const realM = baseM * sc;
                      return (
                        <div key={axis}>
                          <div className="flex items-center justify-between font-bold mb-0.5">
                            <span>{label}</span>
                            <span className="font-mono text-[10px]">
                              {realM.toFixed(2)}m ({sc.toFixed(2)}x)
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => controller.scaleSelectedAxis(axis, sc - 0.05, true)}
                              className="w-6 h-5 rounded bg-[#efe8d8] hover:bg-[#f2c844] border border-[#2b2622]/35 font-black text-[10px] shrink-0 cursor-pointer"
                            >
                              -
                            </button>
                            <input
                              type="range"
                              min={0.2}
                              max={3.5}
                              step={0.05}
                              value={Math.min(3.5, Math.max(0.2, sc))}
                              onPointerDown={() => controller.beginContinuousEdit()}
                              onPointerUp={() => controller.endContinuousEdit()}
                              onChange={(e) =>
                                controller.scaleSelectedAxis(axis, parseFloat(e.target.value), false)
                              }
                              className="flex-1 accent-[#4a6fa5]"
                            />
                            <button
                              type="button"
                              onClick={() => controller.scaleSelectedAxis(axis, sc + 0.05, true)}
                              className="w-6 h-5 rounded bg-[#efe8d8] hover:bg-[#f2c844] border border-[#2b2622]/35 font-black text-[10px] shrink-0 cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Rotation Controls */}
                  <div className="space-y-1.5 pt-1.5 border-t border-[#2b2622]/15">
                    <div className="flex items-center justify-between font-bold">
                      <span className="text-[10px] font-black uppercase text-[#6e5c47] flex items-center gap-1">
                        <RotateCw className="w-3 h-3" /> Rotate Y
                      </span>
                      <span className="font-mono text-[10px]">{rotDeg}°</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={355}
                      step={5}
                      value={rotDeg}
                      onPointerDown={() => controller.beginContinuousEdit()}
                      onPointerUp={() => controller.endContinuousEdit()}
                      onChange={(e) =>
                        controller.updateSelectedTransform(
                          { rotY: (parseFloat(e.target.value) * Math.PI) / 180 },
                          false
                        )
                      }
                      className="w-full accent-[#5aa86e]"
                    />
                    <div className="grid grid-cols-4 gap-1">
                      {[-90, -15, 15, 90].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => controller.rotateSelected(d)}
                          className="py-1 rounded bg-[#efe8d8] hover:bg-[#f2c844] border border-[#2b2622]/30 font-mono text-[10px] font-black cursor-pointer"
                        >
                          {d > 0 ? `+${d}°` : `${d}°`}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          JSON EXPORT / IMPORT / RESET ALL MODAL
      ===================================================================== */}
      {jsonModalOpen && (
        <div
          onPointerDown={stopProp}
          onWheel={stopProp}
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
        >
          <div className="w-full max-w-[460px] max-h-[88dvh] flex flex-col rounded-2xl bg-[#faf6ec] border-[3px] border-[#2b2622] shadow-[5px_5px_0_#2b2622] overflow-hidden">
            <div className="px-4 py-2.5 bg-[#f2c844] border-b-2 border-[#2b2622] flex items-center justify-between">
              <span className="text-sm font-black">Interior Layout Save / Import</span>
              <button
                type="button"
                onClick={() => setJsonModalOpen(false)}
                className="p-1 rounded hover:bg-[#2b2622]/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 space-y-2.5 overflow-y-auto text-xs">
              <p className="text-[11px] font-semibold text-[#5e5245]">
                Your interior edits auto-save automatically. You can also copy, download, or paste a layout JSON below.
              </p>
              <textarea
                value={jsonText}
                onChange={(e) => setJsonText(e.target.value)}
                rows={7}
                className="w-full p-2 rounded-xl bg-white border-2 border-[#2b2622]/40 font-mono text-[10px] outline-none focus:border-[#4a6fa5]"
              />
              {jsonStatus && (
                <div className="px-2.5 py-1.5 rounded-lg bg-[#efe8d8] border border-[#2b2622]/30 font-bold text-[11px]">
                  {jsonStatus}
                </div>
              )}
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="flex items-center justify-center gap-1 py-2 rounded-xl bg-[#efe8d8] hover:bg-[#f2c844] border-2 border-[#2b2622] font-black cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" /> Copy
                </button>
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="flex items-center justify-center gap-1 py-2 rounded-xl bg-[#efe8d8] hover:bg-[#f2c844] border-2 border-[#2b2622] font-black cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> File
                </button>
                <button
                  type="button"
                  onClick={handleImportJson}
                  className="flex items-center justify-center gap-1 py-2 rounded-xl bg-[#4a6fa5] hover:bg-[#587fb8] text-white border-2 border-[#2b2622] font-black cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" /> Apply
                </button>
              </div>

              <div className="pt-2 border-t border-[#2b2622]/20">
                {!confirmResetAll ? (
                  <button
                    type="button"
                    onClick={() => setConfirmResetAll(true)}
                    className="w-full py-2 rounded-xl bg-[#c94a38] hover:bg-[#d95745] text-white border-2 border-[#2b2622] font-black cursor-pointer"
                  >
                    Reset Entire House to Default
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        controller.resetAll();
                        setJsonModalOpen(false);
                      }}
                      className="flex-1 flex items-center justify-center gap-1 py-2 rounded-xl bg-[#c94a38] text-white border-2 border-[#2b2622] font-black cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" /> Confirm Reset All
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetAll(false)}
                      className="px-3 py-2 rounded-xl bg-[#efe8d8] border-2 border-[#2b2622] font-black cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
