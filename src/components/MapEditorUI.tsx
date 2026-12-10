import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Box,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  EyeOff,
  FlipHorizontal,
  Grid,
  Layers,
  Lock,
  Magnet,
  MousePointer,
  PenTool,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  Scissors,
  Search,
  Sliders,
  SquareDashed,
  Trash2,
  Undo2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  EditorSnapshot,
  GridSnapMode,
  LayerCategory,
  WallStyle,
} from '../tsukimidai/editor/types';
import { PALETTE_CATALOG } from '../tsukimidai/editor/defaultLayout';
import { MapEditorController, MarqueeRect } from '../tsukimidai/editor/editorController';

interface MapEditorUIProps {
  editor: MapEditorController;
  snapshot: EditorSnapshot;
  marquee: MarqueeRect | null;
  onPlayHere: () => void;
  onExitEditor: () => void;
}

const GRID_MODES: GridSnapMode[] = [0, 0.25, 0.5, 1];
const WALL_STYLES: Array<{ id: WallStyle; label: string }> = [
  { id: 'block', label: 'Block' },
  { id: 'stone', label: 'Stone' },
  { id: 'wood', label: 'Wood' },
  { id: 'hedge', label: 'Hedge' },
  { id: 'iron', label: 'Iron' },
];
const LAYER_LIST: Array<{ id: LayerCategory; label: string }> = [
  { id: 'buildings', label: 'Buildings' },
  { id: 'walls', label: 'Walls' },
  { id: 'trees', label: 'Trees' },
  { id: 'props', label: 'Props' },
  { id: 'roads', label: 'Roads' },
];
const PALETTE_GROUPS = [
  'All',
  'Trees & Nature',
  'Street & Props',
  'Walls & Fences',
  'Houses & Hero',
  'Roads',
] as const;

export const MapEditorUI: React.FC<MapEditorUIProps> = ({
  editor,
  snapshot,
  marquee,
  onPlayHere,
  onExitEditor,
}) => {
  const [toolbarCollapsed, setToolbarCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteGroup, setPaletteGroup] = useState<(typeof PALETTE_GROUPS)[number]>('All');
  const [paletteSearch, setPaletteSearch] = useState('');
  const [layersOpen, setLayersOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [jsonFeedback, setJsonFeedback] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'delete' | 'reset' | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredPalette = useMemo(() => {
    const q = paletteSearch.trim().toLowerCase();
    return PALETTE_CATALOG.filter((item) => {
      if (paletteGroup !== 'All' && item.group !== paletteGroup) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
      );
    });
  }, [paletteGroup, paletteSearch]);

  const cycleGridSnap = () => {
    const idx = GRID_MODES.indexOf(snapshot.gridSnap);
    editor.setGridSnap(GRID_MODES[(idx + 1) % GRID_MODES.length]);
  };

  const openSaveLoadModal = () => {
    setJsonText(editor.exportLayoutJson());
    setJsonFeedback(null);
    setSaveModalOpen(true);
  };

  const handleCopyJson = async () => {
    const text = editor.exportLayoutJson();
    setJsonText(text);
    try {
      await navigator.clipboard.writeText(text);
      setJsonFeedback('Copied layout JSON to clipboard!');
    } catch {
      setJsonFeedback('Ready below — select all and copy manually.');
    }
  };

  const handleApplyPastedJson = () => {
    const res = editor.importLayoutJson(jsonText);
    if (res.ok) {
      setJsonFeedback('Layout loaded successfully!');
      setTimeout(() => setSaveModalOpen(false), 600);
    } else {
      setJsonFeedback(res.error || 'Invalid JSON.');
    }
  };

  const handleDownloadJson = () => {
    try {
      const text = editor.exportLayoutJson();
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'layout.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setJsonFeedback('Downloaded layout.json');
    } catch {
      setJsonFeedback('Could not trigger download in this browser.');
    }
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      setJsonText(content);
      const res = editor.importLayoutJson(content);
      setJsonFeedback(res.ok ? `Loaded ${file.name}!` : res.error || 'Invalid layout file.');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const sel = snapshot.primarySelected;

  return (
    <div className="pointer-events-none fixed inset-0 z-30 select-none text-[#2b2622]">
      {/* Multi-Select 2D Drag-Box Marquee */}
      {marquee && (
        <div
          style={{
            left: marquee.x,
            top: marquee.y,
            width: marquee.w,
            height: marquee.h,
          }}
          className="fixed z-40 border-2 border-[#facc15] bg-[#facc15]/20 pointer-events-none"
        />
      )}

      {/* TOP-LEFT COMPACT EDITOR HEADER */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-auto fixed z-30 flex flex-wrap items-center gap-1.5 max-w-[66vw]"
        style={{
          top: 'max(8px, env(safe-area-inset-top))',
          left: 'max(8px, env(safe-area-inset-left))',
        }}
      >
        <button
          type="button"
          onClick={onExitEditor}
          className="px-2.5 py-2 rounded-lg bg-[#2b2622] text-[#faf6ec] border-2 border-[#2b2622] text-xs font-black shadow-[2px_2px_0_#000] cursor-pointer"
        >
          Exit
        </button>

        <button
          type="button"
          onClick={onPlayHere}
          className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-[#5aa86e] hover:bg-[#66b87b] text-white border-2 border-[#2b2622] text-xs font-black shadow-[2px_2px_0_#2b2622] cursor-pointer"
          title="Drop player at editor camera position and play test"
        >
          <Play className="w-3.5 h-3.5 fill-white" />
          <span>Play here</span>
        </button>

        <button
          type="button"
          onClick={() => editor.setViewMode(snapshot.viewMode === 'iso' ? 'free' : 'iso')}
          className="px-2.5 py-2 rounded-lg bg-[#4a6fa5] text-white border-2 border-[#2b2622] text-xs font-black shadow-[2px_2px_0_#2b2622] cursor-pointer"
          title="Toggle Iso View / Free View"
        >
          {snapshot.viewMode === 'iso' ? 'Iso View' : 'Free View'}
        </button>

        <div className="flex items-center bg-[#faf6ec] border-2 border-[#2b2622] rounded-lg shadow-[2px_2px_0_#2b2622] overflow-hidden">
          <button
            type="button"
            disabled={!snapshot.canUndo}
            onClick={() => editor.undo()}
            className="flex items-center gap-1 px-2 py-2 text-xs font-black disabled:opacity-35 hover:bg-[#efe8d8] cursor-pointer"
            title={`Undo (${snapshot.undoCount})`}
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline font-mono text-[10px]">{snapshot.undoCount}</span>
          </button>
          <div className="w-[1.5px] h-5 bg-[#2b2622]/25" />
          <button
            type="button"
            disabled={!snapshot.canRedo}
            onClick={() => editor.redo()}
            className="flex items-center gap-1 px-2 py-2 text-xs font-black disabled:opacity-35 hover:bg-[#efe8d8] cursor-pointer"
            title={`Redo (${snapshot.redoCount})`}
          >
            <Redo2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline font-mono text-[10px]">{snapshot.redoCount}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setLayersOpen((v) => !v)}
          className={`flex items-center gap-1 px-2.5 py-2 rounded-lg border-2 border-[#2b2622] text-xs font-black shadow-[2px_2px_0_#2b2622] cursor-pointer ${
            layersOpen ? 'bg-[#f2c844]' : 'bg-[#faf6ec]'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Layers</span>
        </button>

        <button
          type="button"
          onClick={() => editor.toggleShowColliders()}
          className={`flex items-center gap-1 px-2.5 py-2 rounded-lg border-2 border-[#2b2622] text-xs font-black shadow-[2px_2px_0_#2b2622] cursor-pointer ${
            snapshot.showColliders ? 'bg-[#22c55e] text-white' : 'bg-[#faf6ec]'
          }`}
          title="Toggle Collider Boxes"
        >
          <Box className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Colliders</span>
        </button>

        <button
          type="button"
          onClick={openSaveLoadModal}
          className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-[#faf6ec] border-2 border-[#2b2622] text-xs font-black shadow-[2px_2px_0_#2b2622] cursor-pointer"
          title="Save / Load JSON Layout"
        >
          <Save className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">JSON</span>
        </button>

        <button
          type="button"
          onClick={() => setConfirmAction('reset')}
          className="px-2 py-2 rounded-lg bg-[#faf6ec] hover:bg-[#fee2e2] border-2 border-[#2b2622] text-[#b91c1c] text-xs font-black shadow-[2px_2px_0_#2b2622] cursor-pointer"
          title="Reset to default layout"
        >
          Reset
        </button>
      </div>

      {/* LAYERS POPOVER */}
      {layersOpen && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto fixed z-40 w-[200px] rounded-xl bg-[#faf6ec] border-2 border-[#2b2622] shadow-[4px_4px_0_#2b2622] p-2.5 space-y-1.5"
          style={{
            top: 'calc(max(8px, env(safe-area-inset-top)) + 44px)',
            left: 'max(8px, env(safe-area-inset-left))',
          }}
        >
          <div className="flex items-center justify-between text-[11px] font-black uppercase border-b border-[#2b2622]/20 pb-1">
            <span>Layers ({snapshot.totalObjects})</span>
            <button type="button" onClick={() => setLayersOpen(false)} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {LAYER_LIST.map((layer) => {
            const visible = snapshot.layerVisibility[layer.id];
            return (
              <button
                key={layer.id}
                type="button"
                onClick={() => editor.setLayerVisible(layer.id, !visible)}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
                  visible
                    ? 'bg-[#efe8d8] border-[#2b2622]/30 text-[#2b2622]'
                    : 'bg-[#e5e5e5] border-[#2b2622]/15 text-[#2b2622]/45'
                }`}
              >
                <span>{layer.label}</span>
                {visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              </button>
            );
          })}
        </div>
      )}

      {/* TOP-CENTER ACTIVE TOOL / DRAW WALL / STATUS BANNER */}
      {(snapshot.statusMessage || snapshot.tool !== 'select' || snapshot.pairDistance !== null) && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto fixed left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5"
          style={{ top: 'max(52px, calc(env(safe-area-inset-top) + 46px))' }}
        >
          {snapshot.pairDistance !== null && (
            <div className="px-3 py-1 rounded-lg bg-[#2b2622] text-[#f2c844] border-2 border-[#f2c844] text-xs font-black shadow-[2px_2px_0_#000]">
              Distance (2 selected): {snapshot.pairDistance.toFixed(2)} m
            </div>
          )}

          {snapshot.tool === 'drawWall' && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#f2c844] border-2 border-[#2b2622] shadow-[3px_3px_0_#2b2622] text-xs font-black">
              <span>
                Draw Wall ({snapshot.drawWallSettings.wallStyle}, {snapshot.drawWallSettings.height.toFixed(1)}m):
                {snapshot.drawWallPointsCount === 0 ? ' Tap Point A' : ' Tap next point'}
              </span>
              <button
                type="button"
                onClick={() => editor.finishWallChain()}
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#2b2622] text-[#faf6ec] text-[11px] font-black cursor-pointer"
              >
                <Check className="w-3 h-3" />
                Done
              </button>
            </div>
          )}

          {snapshot.tool === 'place' && (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#4a6fa5] text-white border-2 border-[#2b2622] shadow-[3px_3px_0_#2b2622] text-xs font-black">
              <span>Tap ground to place object</span>
              <button
                type="button"
                onClick={() => editor.setTool('select')}
                className="px-2 py-0.5 rounded bg-[#2b2622] text-[#faf6ec] text-[11px] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}

          {snapshot.statusMessage && (
            <div className="px-3 py-1 rounded-lg bg-[#faf6ec] border-2 border-[#2b2622] text-[11px] font-extrabold shadow-[2px_2px_0_#2b2622]">
              {snapshot.statusMessage}
            </div>
          )}
        </div>
      )}

      {/* TOP-RIGHT SELECTION INSPECTOR / DRAW WALL SETTINGS */}
      {(sel || snapshot.tool === 'drawWall') && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto fixed z-30 w-[235px] sm:w-[260px] max-h-[62dvh] flex flex-col rounded-xl bg-[#faf6ec] border-2 border-[#2b2622] shadow-[4px_4px_0_#2b2622] overflow-hidden"
          style={{
            top: 'max(8px, env(safe-area-inset-top))',
            right: 'max(8px, env(safe-area-inset-right))',
          }}
        >
          <button
            type="button"
            onClick={() => setInspectorOpen((v) => !v)}
            className="flex items-center justify-between px-3 py-2 bg-[#f2c844] border-b-2 border-[#2b2622] text-xs font-black cursor-pointer"
          >
            <span className="truncate flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 shrink-0" />
              {snapshot.tool === 'drawWall'
                ? 'Wall Brush Settings'
                : snapshot.selectedIds.length > 1
                  ? `${snapshot.selectedIds.length} Objects Selected`
                  : sel?.name}
            </span>
            {inspectorOpen ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
          </button>

          {inspectorOpen && (
            <div className="p-2.5 space-y-2.5 overflow-y-auto text-[11px] font-bold">
              {/* Draw Wall Brush Settings */}
              {snapshot.tool === 'drawWall' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-5 gap-1">
                    {WALL_STYLES.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => editor.setDrawWallSettings({ wallStyle: st.id })}
                        className={`py-1 rounded border border-[#2b2622] text-[10px] font-black cursor-pointer ${
                          snapshot.drawWallSettings.wallStyle === st.id
                            ? 'bg-[#2b2622] text-[#f2c844]'
                            : 'bg-[#efe8d8]'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                  <div>
                    <div className="flex justify-between">
                      <span>Height</span>
                      <span className="font-mono">{snapshot.drawWallSettings.height.toFixed(2)} m</span>
                    </div>
                    <input
                      type="range"
                      min={0.4}
                      max={4.0}
                      step={0.1}
                      value={snapshot.drawWallSettings.height}
                      onChange={(e) => editor.setDrawWallSettings({ height: parseFloat(e.target.value) })}
                      className="w-full accent-[#2b2622]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between">
                      <span>Thickness</span>
                      <span className="font-mono">{snapshot.drawWallSettings.thickness.toFixed(2)} m</span>
                    </div>
                    <input
                      type="range"
                      min={0.12}
                      max={0.8}
                      step={0.04}
                      value={snapshot.drawWallSettings.thickness}
                      onChange={(e) => editor.setDrawWallSettings({ thickness: parseFloat(e.target.value) })}
                      className="w-full accent-[#2b2622]"
                    />
                  </div>
                  <label className="flex items-center justify-between px-2 py-1 rounded bg-[#efe8d8] cursor-pointer">
                    <span>Top Coping Cap</span>
                    <input
                      type="checkbox"
                      checked={snapshot.drawWallSettings.hasCap}
                      onChange={(e) => editor.setDrawWallSettings({ hasCap: e.target.checked })}
                      className="accent-[#2b2622]"
                    />
                  </label>
                </div>
              )}

              {/* Selected Object Details & Controls */}
              {sel && snapshot.tool !== 'drawWall' && (
                <>
                  {/* ID + Coords + Rot + Scale readout */}
                  <div className="rounded-lg bg-[#efe8d8] p-2 space-y-0.5 font-mono text-[10px] border border-[#2b2622]/20">
                    <div className="truncate text-[#4a6fa5] font-bold">ID: {sel.id}</div>
                    <div>
                      Pos: X {sel.x.toFixed(2)}, Z {sel.z.toFixed(2)} · Rot: {sel.rotYDeg}°
                    </div>
                    <div>
                      Scale: {sel.scaleX.toFixed(2)}, {sel.scaleY.toFixed(2)}, {sel.scaleZ.toFixed(2)}
                    </div>
                    {sel.wall && (
                      <div>
                        Wall: {sel.wall.length.toFixed(2)}m · H {sel.wall.height.toFixed(2)}m ·{' '}
                        {sel.wall.openingsCount} open
                      </div>
                    )}
                  </div>

                  {/* Quick Ops: Duplicate, Mirror, Lock, Delete */}
                  <div className="grid grid-cols-4 gap-1">
                    <button
                      type="button"
                      onClick={() => editor.duplicateSelected()}
                      className="flex flex-col items-center py-1.5 rounded-lg bg-[#efe8d8] hover:bg-[#e5dbc5] border border-[#2b2622] cursor-pointer"
                      title="Duplicate"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span className="text-[9px] mt-0.5">Dup</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => editor.mirrorSelected()}
                      className="flex flex-col items-center py-1.5 rounded-lg bg-[#efe8d8] hover:bg-[#e5dbc5] border border-[#2b2622] cursor-pointer"
                      title="Mirror"
                    >
                      <FlipHorizontal className="w-3.5 h-3.5" />
                      <span className="text-[9px] mt-0.5">Mirror</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => editor.toggleLockSelected()}
                      className={`flex flex-col items-center py-1.5 rounded-lg border border-[#2b2622] cursor-pointer ${
                        sel.locked ? 'bg-[#f2c844]' : 'bg-[#efe8d8]'
                      }`}
                      title="Lock / Unlock"
                    >
                      {sel.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                      <span className="text-[9px] mt-0.5">{sel.locked ? 'Locked' : 'Lock'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmAction('delete')}
                      className="flex flex-col items-center py-1.5 rounded-lg bg-[#fee2e2] hover:bg-[#fecaca] text-[#b91c1c] border border-[#b91c1c] cursor-pointer"
                      title="Delete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span className="text-[9px] mt-0.5">Del</span>
                    </button>
                  </div>

                  {/* Fine Nudge 0.1m + Rotate */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="grid grid-cols-3 gap-0.5 w-[88px] shrink-0">
                      <div />
                      <button
                        type="button"
                        onClick={() => editor.nudgeSelected(0, -0.1)}
                        className="p-1.5 rounded bg-[#efe8d8] border border-[#2b2622] flex justify-center cursor-pointer active:bg-[#f2c844]"
                        title="Nudge -Z (0.1m)"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <div />
                      <button
                        type="button"
                        onClick={() => editor.nudgeSelected(-0.1, 0)}
                        className="p-1.5 rounded bg-[#efe8d8] border border-[#2b2622] flex justify-center cursor-pointer active:bg-[#f2c844]"
                        title="Nudge -X (0.1m)"
                      >
                        <ArrowLeft className="w-3 h-3" />
                      </button>
                      <div className="flex items-center justify-center text-[8px] font-mono opacity-60">0.1m</div>
                      <button
                        type="button"
                        onClick={() => editor.nudgeSelected(0.1, 0)}
                        className="p-1.5 rounded bg-[#efe8d8] border border-[#2b2622] flex justify-center cursor-pointer active:bg-[#f2c844]"
                        title="Nudge +X (0.1m)"
                      >
                        <ArrowRight className="w-3 h-3" />
                      </button>
                      <div />
                      <button
                        type="button"
                        onClick={() => editor.nudgeSelected(0, 0.1)}
                        className="p-1.5 rounded bg-[#efe8d8] border border-[#2b2622] flex justify-center cursor-pointer active:bg-[#f2c844]"
                        title="Nudge +Z (0.1m)"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <div />
                    </div>

                    <div className="flex-1 space-y-1">
                      <div className="text-[10px] uppercase opacity-70">Rotate</div>
                      <div className="grid grid-cols-3 gap-1">
                        <button
                          type="button"
                          onClick={() => editor.rotateSelected(-15)}
                          className="py-1.5 rounded bg-[#efe8d8] border border-[#2b2622] text-[10px] font-black flex items-center justify-center cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3 mr-0.5" />15
                        </button>
                        <button
                          type="button"
                          onClick={() => editor.rotateSelected(15)}
                          className="py-1.5 rounded bg-[#efe8d8] border border-[#2b2622] text-[10px] font-black flex items-center justify-center cursor-pointer"
                        >
                          <RotateCw className="w-3 h-3 mr-0.5" />15
                        </button>
                        <button
                          type="button"
                          onClick={() => editor.rotateSelected(90)}
                          className="py-1.5 rounded bg-[#f2c844] border border-[#2b2622] text-[10px] font-black cursor-pointer"
                        >
                          90°
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Scale +/-5% with Lock Proportions */}
                  <div className="space-y-1 border-t border-[#2b2622]/15 pt-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase opacity-75">Scale (±5%)</span>
                      <label className="flex items-center gap-1 text-[10px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={snapshot.lockProportions}
                          onChange={() => editor.toggleLockProportions()}
                          className="accent-[#2b2622]"
                        />
                        Lock prop
                      </label>
                    </div>
                    {snapshot.lockProportions ? (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => editor.scaleSelected('all', -0.05)}
                          className="py-1.5 rounded bg-[#efe8d8] border border-[#2b2622] font-black cursor-pointer"
                        >
                          -5% All
                        </button>
                        <button
                          type="button"
                          onClick={() => editor.scaleSelected('all', 0.05)}
                          className="py-1.5 rounded bg-[#efe8d8] border border-[#2b2622] font-black cursor-pointer"
                        >
                          +5% All
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 gap-1">
                        {(['x', 'y', 'z'] as const).map((axis) => (
                          <div key={axis} className="flex items-center border border-[#2b2622] rounded overflow-hidden">
                            <button
                              type="button"
                              onClick={() => editor.scaleSelected(axis, -0.05)}
                              className="flex-1 py-1 bg-[#efe8d8] font-black cursor-pointer"
                            >
                              -
                            </button>
                            <span className="px-1 text-[9px] uppercase font-mono">{axis}</span>
                            <button
                              type="button"
                              onClick={() => editor.scaleSelected(axis, 0.05)}
                              className="flex-1 py-1 bg-[#efe8d8] font-black cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Wall / Hedge / Compound Wall Height & Openings */}
                  {(sel.wall || sel.compoundWallHeight !== undefined) && (
                    <div className="space-y-1.5 border-t border-[#2b2622]/15 pt-2">
                      <div className="flex justify-between">
                        <span>{sel.wall ? 'Wall Height' : 'Compound Wall Height'}</span>
                        <span className="font-mono">
                          {(sel.wall?.height ?? sel.compoundWallHeight ?? 1.05).toFixed(2)} m
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.4}
                        max={4.0}
                        step={0.1}
                        value={sel.wall?.height ?? sel.compoundWallHeight ?? 1.05}
                        onChange={(e) =>
                          editor.updateSelectedWallParams({ height: parseFloat(e.target.value) })
                        }
                        className="w-full accent-[#2b2622]"
                      />

                      {sel.wall && (
                        <>
                          <div className="grid grid-cols-5 gap-1">
                            {WALL_STYLES.map((st) => (
                              <button
                                key={st.id}
                                type="button"
                                onClick={() => editor.updateSelectedWallParams({ wallStyle: st.id })}
                                className={`py-1 rounded border border-[#2b2622] text-[9px] font-black cursor-pointer ${
                                  sel.wall?.wallStyle === st.id
                                    ? 'bg-[#2b2622] text-[#f2c844]'
                                    : 'bg-[#efe8d8]'
                                }`}
                              >
                                {st.label}
                              </button>
                            ))}
                          </div>

                          <label className="flex items-center justify-between px-2 py-1 rounded bg-[#efe8d8] cursor-pointer">
                            <span>Cap</span>
                            <input
                              type="checkbox"
                              checked={sel.wall.hasCap}
                              onChange={(e) => editor.updateSelectedWallParams({ hasCap: e.target.checked })}
                              className="accent-[#2b2622]"
                            />
                          </label>

                          <div className="grid grid-cols-3 gap-1">
                            <button
                              type="button"
                              onClick={() => editor.addOpeningToSelectedWall('gate')}
                              className="py-1.5 rounded bg-[#f2c844] border border-[#2b2622] text-[10px] font-black cursor-pointer"
                            >
                              + Gate
                            </button>
                            <button
                              type="button"
                              onClick={() => editor.addOpeningToSelectedWall('door')}
                              className="py-1.5 rounded bg-[#f2c844] border border-[#2b2622] text-[10px] font-black cursor-pointer"
                            >
                              + Door
                            </button>
                            <button
                              type="button"
                              onClick={() => editor.splitSelectedWall()}
                              className="flex items-center justify-center gap-0.5 py-1.5 rounded bg-[#4a6fa5] text-white border border-[#2b2622] text-[10px] font-black cursor-pointer"
                            >
                              <Scissors className="w-3 h-3" />
                              Split
                            </button>
                          </div>

                          {sel.wall.openingsCount > 0 && (
                            <button
                              type="button"
                              onClick={() => editor.clearSelectedWallOpenings()}
                              className="w-full py-1 rounded bg-[#efe8d8] border border-[#2b2622]/40 text-[10px] font-bold cursor-pointer"
                            >
                              Clear {sel.wall.openingsCount} Opening(s)
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* COLLAPSIBLE ADD PALETTE DRAWER */}
      {paletteOpen && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto fixed left-1/2 -translate-x-1/2 z-40 w-[94vw] max-w-[660px] rounded-2xl bg-[#faf6ec] border-[3px] border-[#2b2622] shadow-[5px_5px_0_#2b2622] overflow-hidden"
          style={{ bottom: 'calc(max(8px, env(safe-area-inset-bottom)) + 64px)' }}
        >
          <div className="flex items-center gap-2 px-3 py-2 bg-[#f2c844] border-b-2 border-[#2b2622]">
            <Search className="w-4 h-4 shrink-0" />
            <input
              type="text"
              value={paletteSearch}
              onChange={(e) => setPaletteSearch(e.target.value)}
              placeholder="Search trees, houses, props, walls..."
              className="flex-1 bg-[#faf6ec] px-2.5 py-1 rounded-lg border-2 border-[#2b2622] text-xs font-bold outline-none"
            />
            <button
              type="button"
              onClick={() => setPaletteOpen(false)}
              className="p-1 rounded-lg bg-[#faf6ec] border-2 border-[#2b2622] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1 px-2.5 py-1.5 bg-[#efe8d8] border-b border-[#2b2622]/20 overflow-x-auto">
            {PALETTE_GROUPS.map((grp) => (
              <button
                key={grp}
                type="button"
                onClick={() => setPaletteGroup(grp)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-black whitespace-nowrap border cursor-pointer ${
                  paletteGroup === grp
                    ? 'bg-[#2b2622] text-[#f2c844] border-[#2b2622]'
                    : 'bg-[#faf6ec] text-[#2b2622] border-[#2b2622]/25'
                }`}
              >
                {grp}
              </button>
            ))}
          </div>

          <div className="p-2.5 grid grid-cols-3 sm:grid-cols-5 gap-1.5 max-h-[34dvh] overflow-y-auto">
            {filteredPalette.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  editor.selectPaletteItem(item.id);
                  setPaletteOpen(false);
                }}
                className="flex items-center gap-1.5 px-2 py-2 rounded-lg bg-[#efe8d8] hover:bg-[#f2c844] border-2 border-[#2b2622]/40 text-left cursor-pointer"
              >
                <span
                  style={{ backgroundColor: item.color }}
                  className="w-3.5 h-3.5 rounded shrink-0 border border-[#2b2622]"
                />
                <span className="text-[11px] font-extrabold leading-tight line-clamp-2">
                  {item.name}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* COLLAPSIBLE BOTTOM TOOLBAR (Touch-friendly large buttons) */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-auto fixed left-1/2 -translate-x-1/2 z-30 flex flex-col items-center"
        style={{ bottom: 'max(8px, env(safe-area-inset-bottom))' }}
      >
        <button
          type="button"
          onClick={() => setToolbarCollapsed((v) => !v)}
          className="mb-1 px-3 py-0.5 rounded-t-lg bg-[#2b2622] text-[#f2c844] text-[10px] font-black flex items-center gap-1 cursor-pointer"
        >
          {toolbarCollapsed ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          <span>{toolbarCollapsed ? 'Tools' : 'Hide'}</span>
        </button>

        {!toolbarCollapsed && (
          <div className="flex items-center gap-1.5 px-2.5 py-2 rounded-2xl bg-[#faf6ec] border-[2.5px] border-[#2b2622] shadow-[4px_4px_0_#2b2622] max-w-[96vw] overflow-x-auto">
            <button
              type="button"
              onClick={() => {
                setPaletteOpen(false);
                editor.setTool('select');
              }}
              className={`flex items-center gap-1 px-3 py-2 rounded-xl border-2 border-[#2b2622] text-xs font-black whitespace-nowrap cursor-pointer ${
                snapshot.tool === 'select' ? 'bg-[#f2c844]' : 'bg-[#efe8d8]'
              }`}
            >
              <MousePointer className="w-4 h-4" />
              <span>Select</span>
            </button>

            <button
              type="button"
              onClick={() => editor.toggleMultiSelect()}
              className={`flex items-center gap-1 px-3 py-2 rounded-xl border-2 border-[#2b2622] text-xs font-black whitespace-nowrap cursor-pointer ${
                snapshot.multiSelect ? 'bg-[#4a6fa5] text-white' : 'bg-[#efe8d8]'
              }`}
              title="Multi-select tap & drag-box"
            >
              <SquareDashed className="w-4 h-4" />
              <span>Multi</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPaletteOpen(false);
                editor.setTool(snapshot.tool === 'drawWall' ? 'select' : 'drawWall');
              }}
              className={`flex items-center gap-1 px-3 py-2 rounded-xl border-2 border-[#2b2622] text-xs font-black whitespace-nowrap cursor-pointer ${
                snapshot.tool === 'drawWall' ? 'bg-[#f2c844]' : 'bg-[#efe8d8]'
              }`}
            >
              <PenTool className="w-4 h-4" />
              <span>Draw Wall</span>
            </button>

            <button
              type="button"
              onClick={() => setPaletteOpen((v) => !v)}
              className={`flex items-center gap-1 px-3 py-2 rounded-xl border-2 border-[#2b2622] text-xs font-black whitespace-nowrap cursor-pointer ${
                paletteOpen || snapshot.tool === 'place' ? 'bg-[#5aa86e] text-white' : 'bg-[#efe8d8]'
              }`}
            >
              <Plus className="w-4 h-4" />
              <span>Add</span>
            </button>

            <button
              type="button"
              onClick={cycleGridSnap}
              className={`flex items-center gap-1 px-3 py-2 rounded-xl border-2 border-[#2b2622] text-xs font-black whitespace-nowrap cursor-pointer ${
                snapshot.gridSnap > 0 ? 'bg-[#2b2622] text-[#f2c844]' : 'bg-[#efe8d8]'
              }`}
              title="Cycle Grid Snap (Off / 0.25 / 0.5 / 1m)"
            >
              <Grid className="w-4 h-4" />
              <span>{snapshot.gridSnap === 0 ? 'Grid: Off' : `${snapshot.gridSnap}m`}</span>
            </button>

            <button
              type="button"
              onClick={() => editor.toggleSnapToRoad()}
              className={`flex items-center gap-1 px-3 py-2 rounded-xl border-2 border-[#2b2622] text-xs font-black whitespace-nowrap cursor-pointer ${
                snapshot.snapToRoad ? 'bg-[#2b2622] text-[#f2c844]' : 'bg-[#efe8d8]'
              }`}
              title="Snap to road edge"
            >
              <Magnet className="w-4 h-4" />
              <span>Road Snap</span>
            </button>
          </div>
        )}
      </div>

      {/* SAVE / LOAD JSON MODAL */}
      {saveModalOpen && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setSaveModalOpen(false)}
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[480px] max-h-[88dvh] flex flex-col rounded-2xl bg-[#faf6ec] border-[3px] border-[#2b2622] shadow-[5px_5px_0_#2b2622] overflow-hidden"
          >
            <div className="flex items-center justify-between px-4 py-2.5 bg-[#f2c844] border-b-2 border-[#2b2622]">
              <h3 className="text-sm font-black uppercase">Save / Load Layout JSON</h3>
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                className="p-1 rounded-lg bg-[#faf6ec] border-2 border-[#2b2622] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3.5 space-y-2.5 overflow-y-auto">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#efe8d8] hover:bg-[#e5dbc5] border-2 border-[#2b2622] text-xs font-black cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy layout JSON
                </button>
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#efe8d8] hover:bg-[#e5dbc5] border-2 border-[#2b2622] text-xs font-black cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download layout.json
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#4a6fa5] text-white border-2 border-[#2b2622] text-xs font-black cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Load layout.json
                </button>
                <button
                  type="button"
                  onClick={handleApplyPastedJson}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#5aa86e] text-white border-2 border-[#2b2622] text-xs font-black cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Paste / Apply JSON
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileSelected}
                className="hidden"
              />

              {jsonFeedback && (
                <div className="px-3 py-1.5 rounded-lg bg-[#f2c844]/40 border border-[#2b2622] text-xs font-bold">
                  {jsonFeedback}
                </div>
              )}

              <textarea
                value={jsonText}
                onChange={(e) => setJsonText(e.target.value)}
                rows={8}
                spellCheck={false}
                placeholder="Paste layout JSON here..."
                className="w-full p-2.5 rounded-lg bg-white border-2 border-[#2b2622] font-mono text-[11px] select-text"
              />
            </div>
          </div>
        </div>
      )}

      {/* IN-APP CONFIRM DIALOG (Delete or Reset to Default) */}
      {confirmAction && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setConfirmAction(null)}
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[320px] rounded-2xl bg-[#faf6ec] border-[3px] border-[#2b2622] shadow-[5px_5px_0_#2b2622] p-4 space-y-3"
          >
            <h3 className="text-sm font-black uppercase text-[#b91c1c]">
              {confirmAction === 'delete' ? 'Delete Selected?' : 'Reset to Default Layout?'}
            </h3>
            <p className="text-xs font-semibold text-[#2b2622]/85">
              {confirmAction === 'delete'
                ? `Delete ${snapshot.selectedIds.length} selected object(s)? You can Undo anytime.`
                : 'Restore the original Tsukimidai town layout? You can still Undo afterwards.'}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="py-2 rounded-lg bg-[#efe8d8] border-2 border-[#2b2622] text-xs font-black cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirmAction === 'delete') editor.deleteSelected();
                  else editor.resetToDefaultLayout();
                  setConfirmAction(null);
                }}
                className="py-2 rounded-lg bg-[#dc2626] text-white border-2 border-[#2b2622] text-xs font-black cursor-pointer"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
