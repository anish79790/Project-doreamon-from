import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Circle,
  FileText,
  Ghost,
  ListChecks,
  ScrollText,
  X,
} from 'lucide-react';
import { NAMES } from '../config/names';
import type { JournalSnapshot } from '../story/storyManager';
import type { LoreNoteDef } from '../story/loreNotes';

type JournalTab = 'notes' | 'chapters' | 'objectives' | 'creatures';

interface JournalModalProps {
  journal: JournalSnapshot;
  initialNoteId?: string | null;
  onClose: () => void;
}

const ScratchedMascotDrawingSvg: React.FC = () => (
  <svg
    viewBox="0 0 260 190"
    className="w-full max-w-[260px] mx-auto my-2 rounded-lg border-2 border-[#8c7a62] bg-[#faf3df] shadow-inner"
    aria-label={`Child crayon drawing of ${NAMES.mascot} with scratched out smile`}
  >
    {/* Crayon sky & sun */}
    <rect x="8" y="8" width="244" height="58" fill="#a8d8f0" opacity="0.7" />
    <circle cx="215" cy="34" r="16" fill="#f5cb5c" />
    {/* Mascot head */}
    <circle cx="130" cy="108" r="52" fill="#6db6c7" stroke="#2b2622" strokeWidth="3" />
    <ellipse cx="130" cy="118" rx="38" ry="34" fill="#ffffff" stroke="#2b2622" strokeWidth="2.5" />
    {/* Unblinking eyes */}
    <circle cx="114" cy="95" r="6" fill="#1d1a1a" />
    <circle cx="146" cy="95" r="6" fill="#1d1a1a" />
    <circle cx="112" cy="93" r="2" fill="#ffffff" />
    <circle cx="144" cy="93" r="2" fill="#ffffff" />
    {/* Red button nose */}
    <circle cx="130" cy="108" r="6.5" fill="#d94545" stroke="#2b2622" strokeWidth="1.5" />
    {/* Furiously scratched-out smile in black & crimson crayon */}
    <g stroke="#1b1616" strokeWidth="5.5" strokeLinecap="round">
      <line x1="88" y1="122" x2="170" y2="136" />
      <line x1="92" y1="138" x2="168" y2="120" />
      <line x1="96" y1="128" x2="166" y2="144" />
      <line x1="90" y1="145" x2="164" y2="126" />
      <line x1="102" y1="118" x2="158" y2="148" />
    </g>
    <g stroke="#991b1b" strokeWidth="3.5" strokeLinecap="round" opacity="0.9">
      <line x1="94" y1="133" x2="168" y2="124" />
      <line x1="98" y1="123" x2="162" y2="142" />
      <line x1="92" y1="142" x2="170" y2="130" />
    </g>
    <text
      x="130"
      y="179"
      textAnchor="middle"
      fontSize="10"
      fontWeight="bold"
      fill="#7a2c2c"
      fontFamily="serif"
    >
      &quot;IT NEVER STOPS SMILING&quot;
    </text>
  </svg>
);

const MicrophoneDrawingSvg: React.FC = () => (
  <svg
    viewBox="0 0 260 190"
    className="w-full max-w-[260px] mx-auto my-2 rounded-lg border-2 border-[#8c7a62] bg-[#faf3df] shadow-inner"
    aria-label="Child crayon drawing of an oversized stage microphone with sound waves"
  >
    <rect x="8" y="8" width="244" height="174" fill="#fff8e8" />
    {/* Stage spotlights */}
    <polygon points="30,12 122,165 62,165" fill="#f5cb5c" opacity="0.28" />
    <polygon points="230,12 198,165 138,165" fill="#e85d56" opacity="0.24" />
    {/* Sound waves */}
    <path d="M 78 68 Q 58 84 78 100" fill="none" stroke="#c83c34" strokeWidth="3.5" strokeLinecap="round" />
    <path d="M 62 56 Q 36 84 62 112" fill="none" stroke="#c83c34" strokeWidth="2.5" strokeLinecap="round" opacity="0.7" />
    <path d="M 182 68 Q 202 84 182 100" fill="none" stroke="#c83c34" strokeWidth="3.5" strokeLinecap="round" />
    <path d="M 198 56 Q 224 84 198 112" fill="none" stroke="#c83c34" strokeWidth="2.5" strokeLinecap="round" opacity="0.7" />
    {/* Oversized microphone head & handle */}
    <rect x="119" y="106" width="22" height="54" rx="5" fill="#3a3d45" stroke="#1f1b18" strokeWidth="3" />
    <circle cx="130" cy="82" r="30" fill="#d9dfe6" stroke="#1f1b18" strokeWidth="3" />
    <line x1="101" y1="82" x2="159" y2="82" stroke="#1f1b18" strokeWidth="3" />
    <path d="M 114 68 Q 130 60 146 68" fill="none" stroke="#5a6370" strokeWidth="2" />
    <path d="M 114 96 Q 130 104 146 96" fill="none" stroke="#5a6370" strokeWidth="2" />
    <text
      x="130"
      y="176"
      textAnchor="middle"
      fontSize="10"
      fontWeight="bold"
      fill="#8b2626"
      fontFamily="serif"
    >
      &quot;KEEP SINGING — DO NOT STOP&quot;
    </text>
  </svg>
);

const BirthdayCardDrawingSvg: React.FC = () => (
  <svg
    viewBox="0 0 260 190"
    className="w-full max-w-[260px] mx-auto my-2 rounded-lg border-2 border-[#8c7a62] bg-[#faf3df] shadow-inner"
    aria-label={`Child crayon drawing of ${NAMES.mascot} inside a glass showcase`}
  >
    <rect x="8" y="8" width="244" height="174" fill="#fffaf0" />
    {/* Pedestal & Display Case */}
    <rect x="78" y="132" width="104" height="24" rx="2" fill="#4f3727" stroke="#2b2622" strokeWidth="2.5" />
    <rect x="86" y="34" width="88" height="98" fill="#d9eef8" fillOpacity="0.55" stroke="#39667e" strokeWidth="2.5" />
    <line x1="94" y1="42" x2="108" y2="62" stroke="#ffffff" strokeWidth="3" opacity="0.7" />
    {/* Mascot inside case */}
    <circle cx="130" cy="80" r="24" fill="#6db6c7" stroke="#2b2622" strokeWidth="2.5" />
    <ellipse cx="130" cy="85" rx="17" ry="15" fill="#ffffff" stroke="#2b2622" strokeWidth="2" />
    <circle cx="122" cy="74" r="3" fill="#1d1a1a" />
    <circle cx="138" cy="74" r="3" fill="#1d1a1a" />
    <circle cx="130" cy="81" r="3.2" fill="#d94545" />
    <path d="M 121 90 Q 130 98 139 90" fill="none" stroke="#1d1a1a" strokeWidth="2.5" strokeLinecap="round" />
    {/* Red birthday ribbon */}
    <path d="M 60 28 L 76 42 M 76 28 L 60 42" stroke="#d94545" strokeWidth="4" strokeLinecap="round" />
    <text
      x="130"
      y="175"
      textAnchor="middle"
      fontSize="10"
      fontWeight="bold"
      fill="#8b2626"
      fontFamily="serif"
    >
      &quot;NEVER OPEN THE CASE&quot;
    </text>
  </svg>
);

export const JournalModal: React.FC<JournalModalProps> = ({
  journal,
  initialNoteId,
  onClose,
}) => {
  const [tab, setTab] = useState<JournalTab>('notes');
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(
    initialNoteId ?? journal.collectedNotes[0]?.id ?? null
  );

  useEffect(() => {
    if (initialNoteId) {
      setTab('notes');
      setSelectedNoteId(initialNoteId);
    }
  }, [initialNoteId]);

  const activeNote: LoreNoteDef | null =
    journal.collectedNotes.find((n) => n.id === selectedNoteId) ??
    journal.collectedNotes[0] ??
    null;

  const isHandwritten =
    activeNote?.paperStyle === 'handwritten' || activeNote?.paperStyle === 'cassette';

  return (
    <div
      onClick={onClose}
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[740px] max-h-[88dvh] flex flex-col rounded-2xl bg-[#f4ebd4] border-[3px] border-[#2b2622] shadow-[6px_6px_0_#2b2622] overflow-hidden text-[#2b2622]"
      >
        {/* Header Bar */}
        <div className="flex items-center justify-between px-4 py-2.5 bg-[#2b2622] text-[#faf6ec] border-b-2 border-[#2b2622]">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#f2c844]" />
            <h2 className="text-sm font-black uppercase tracking-wider">
              {NAMES.player}&apos;s Field Journal
            </h2>
            <span className="px-2 py-0.5 rounded bg-[#f2c844] text-[#2b2622] text-[10px] font-mono font-black">
              H1 {journal.house1NotesCollected}/{journal.house1NotesTotal} · H2 {journal.house2NotesCollected}/{journal.house2NotesTotal} · H3 {journal.house3NotesCollected}/{journal.house3NotesTotal} · H4 {journal.house4NotesCollected}/{journal.house4NotesTotal}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg bg-[#faf6ec] text-[#2b2622] border border-[#2b2622] cursor-pointer"
            aria-label="Close Journal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-4 bg-[#e7dcc1] border-b-2 border-[#2b2622] text-xs font-black">
          {(
            [
              ['notes', `Notes (${journal.collectedNotes.length}/${journal.totalNotesCount})`, FileText],
              ['chapters', 'Chapters', ScrollText],
              ['objectives', 'Objectives', ListChecks],
              ['creatures', `Creatures (${journal.creaturesSeen.length})`, Ghost],
            ] as Array<[JournalTab, string, React.ComponentType<{ className?: string }>]>
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`flex items-center justify-center gap-1.5 py-2.5 px-2 border-r last:border-r-0 border-[#2b2622]/25 cursor-pointer transition-colors ${
                tab === key
                  ? 'bg-[#faf6ec] text-[#2b2622] shadow-[inset_0_-3px_0_#d8604b]'
                  : 'text-[#5b4e3e] hover:bg-[#efe6cf]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4">
          {/* NOTES TAB (Split list + Page-Curl Paper Reader) */}
          {tab === 'notes' && (
            <div className="grid grid-cols-1 sm:grid-cols-[210px_1fr] gap-3 min-h-[300px]">
              <div className="space-y-1.5">
                {journal.collectedNotes.length === 0 ? (
                  <div className="p-3 rounded-xl bg-[#efe6cf] border border-[#2b2622]/25 text-xs font-bold text-[#6e5c47]">
                    No notes found yet. Explore Houses 1–4 carefully — check desks, counters, mailboxes, and shelves.
                  </div>
                ) : (
                  journal.collectedNotes.map((note) => {
                    const selected = activeNote?.id === note.id;
                    const isHiddenWish = note.houseId === 'hidden';
                    const houseBadge = isHiddenWish
                      ? 'HIDDEN'
                      : note.houseId === 'house4_mansion'
                        ? 'H4'
                        : note.houseId === 'house3_store'
                          ? 'H3'
                          : note.houseId === 'house2_garden'
                            ? 'H2'
                            : 'H1';
                    return (
                      <button
                        key={note.id}
                        type="button"
                        onClick={() => setSelectedNoteId(note.id)}
                        className={`w-full text-left px-3 py-2 rounded-xl border-2 cursor-pointer transition-colors ${
                          selected
                            ? isHiddenWish
                              ? 'bg-[#d8604b] text-white border-[#2b2622] shadow-[2px_2px_0_#2b2622]'
                              : 'bg-[#f2c844] border-[#2b2622] shadow-[2px_2px_0_#2b2622]'
                            : isHiddenWish
                              ? 'bg-[#fae1db] border-[#a13b2d] hover:bg-[#f6cfc7]'
                              : 'bg-[#faf6ec] border-[#2b2622]/30 hover:bg-[#efe6cf]'
                        }`}
                      >
                        <div className={`text-[10px] font-mono font-black ${selected && isHiddenWish ? 'text-[#fff1d0]' : 'text-[#6e5c47]'}`}>
                          {isHiddenWish ? '★ HIDDEN PAGE' : `${houseBadge} NOTE #${note.index}`} · {note.roomLabel}
                        </div>
                        <div className="text-xs font-black truncate">{note.title}</div>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Paper Reader with Folded Page-Curl Corner */}
              <div className="relative rounded-xl bg-[#fcf8ec] border-2 border-[#7c6a52] p-4 sm:p-5 shadow-[4px_4px_0_rgba(43,38,34,0.22)] overflow-hidden">
                {/* Subtle Notebook Lined Paper Background */}
                {isHandwritten && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 opacity-35"
                    style={{
                      backgroundImage:
                        'repeating-linear-gradient(transparent, transparent 25px, #b8cce0 26px)',
                      backgroundPositionY: '36px',
                    }}
                  />
                )}

                {/* Folded Page-Curl Corner */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 right-0 w-9 h-9"
                  style={{
                    background:
                      'linear-gradient(225deg, #d8ccb2 46%, #7c6a52 49%, #ece2c9 52%, #fcf8ec 100%)',
                    boxShadow: '-2px 2px 4px rgba(0,0,0,0.16)',
                  }}
                />

                {activeNote ? (
                  <div className="relative z-10 space-y-2.5 pr-6">
                    <div className="text-[10px] font-mono font-black uppercase tracking-wider text-[#8c5a3c]">
                      {activeNote.roomLabel} · {activeNote.dateLabel}
                    </div>
                    <h3 className="text-lg sm:text-xl font-black text-[#26201c] border-b border-[#2b2622]/20 pb-1.5">
                      {activeNote.title}
                    </h3>

                    {activeNote.paperStyle === 'drawing' &&
                      (activeNote.id === 'note_h3_mic_drawing' ? (
                        <MicrophoneDrawingSvg />
                      ) : activeNote.id === 'note_h4_birthday_card' ? (
                        <BirthdayCardDrawingSvg />
                      ) : (
                        <ScratchedMascotDrawingSvg />
                      ))}

                    <div
                      style={
                        isHandwritten
                          ? {
                              fontFamily:
                                "'Segoe Print', 'Bradley Hand', 'Comic Sans MS', 'Marker Felt', cursive",
                            }
                          : activeNote.paperStyle === 'printed'
                            ? { fontFamily: "ui-monospace, 'Courier New', monospace" }
                            : undefined
                      }
                      className="space-y-2.5 text-sm sm:text-[15px] leading-relaxed text-[#2b2520] font-semibold"
                    >
                      {activeNote.bodyParagraphs.map((para, idx) => (
                        <p key={idx}>{para}</p>
                      ))}
                    </div>

                    {activeNote.footnote && (
                      <div className="pt-2 mt-3 border-t border-dashed border-[#2b2622]/25 text-[11px] italic text-[#6e5c47]">
                        {activeNote.footnote}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="relative z-10 h-full flex flex-col items-center justify-center text-center py-10 text-[#6e5c47]">
                    <FileText className="w-8 h-8 mb-2 opacity-45" />
                    <p className="text-xs font-bold">
                      Collected notes appear here in readable parchment view.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* CHAPTERS TAB */}
          {tab === 'chapters' && (
            <div className="space-y-2">
              {journal.allChapters.map((ch) => {
                const isCurrent = ch.id === journal.currentChapterId;
                const isUnlocked = journal.unlockedChapters.some((u) => u.id === ch.id);
                return (
                  <div
                    key={ch.id}
                    className={`p-3 rounded-xl border-2 ${
                      isCurrent
                        ? 'bg-[#fffcf2] border-[#2b2622] shadow-[3px_3px_0_#2b2622]'
                        : isUnlocked
                          ? 'bg-[#faf6ec] border-[#2b2622]/40'
                          : 'bg-[#e8dec7] border-[#2b2622]/20 opacity-65'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-black">
                        {isUnlocked ? ch.title : `Chapter ${ch.number}: ???`}
                      </span>
                      {isCurrent && (
                        <span className="px-2 py-0.5 rounded bg-[#d8604b] text-white text-[10px] font-black uppercase">
                          Current
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs font-semibold text-[#55493a] leading-relaxed">
                      {isUnlocked
                        ? ch.summary
                        : 'Progress further through Tsukimidai to unlock this chapter.'}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {/* OBJECTIVES TAB */}
          {tab === 'objectives' && (
            <div className="space-y-2">
              {journal.activeObjectives.map((obj) => (
                <div
                  key={obj.id}
                  className={`flex items-start gap-2.5 p-3 rounded-xl border-2 ${
                    obj.current
                      ? 'bg-[#fffcf2] border-[#2b2622] shadow-[2px_2px_0_#2b2622]'
                      : 'bg-[#faf6ec] border-[#2b2622]/25'
                  }`}
                >
                  {obj.done ? (
                    <CheckCircle2 className="w-4 h-4 text-[#2e8b57] shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-4 h-4 text-[#d8604b] shrink-0 mt-0.5" />
                  )}
                  <div className="text-xs sm:text-sm font-bold leading-snug">
                    <span className={obj.done ? 'line-through opacity-65' : ''}>{obj.text}</span>
                    {obj.current && (
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-[#f2c844] text-[10px] font-black uppercase">
                        Active
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* CREATURES SEEN TAB */}
          {tab === 'creatures' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-1 text-[11px] font-mono font-bold text-[#6e5c47]">
                <span>CREATURE FIELD GUIDE</span>
                <span>
                  {journal.creaturesSeen.length}/{journal.allCreatureEntries.length} SIGHTED
                </span>
              </div>
              {journal.allCreatureEntries.map((c) => {
                const seen = journal.creaturesSeenIds.includes(c.id);
                if (!seen) {
                  return (
                    <div
                      key={c.id}
                      className="p-3 rounded-xl bg-[#e8dec7] border-2 border-dashed border-[#2b2622]/30 opacity-75 flex items-center justify-between gap-2"
                    >
                      <div>
                        <h3 className="text-xs font-black tracking-wide text-[#5b4e3e]">
                          ??? · Undiscovered Sighting
                        </h3>
                        <p className="text-[11px] font-semibold text-[#6e5c47]">
                          Unlocked automatically upon first visual sighting.
                        </p>
                      </div>
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#2b2622]/15 text-[#5b4e3e]">
                        LOCKED
                      </span>
                    </div>
                  );
                }
                return (
                  <div
                    key={c.id}
                    className="p-3.5 rounded-xl bg-[#fffcf2] border-2 border-[#2b2622] shadow-[3px_3px_0_#2b2622] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-black">{c.name}</h3>
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#2b2622] text-[#f2c844] shrink-0">
                        {c.subtitle}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono font-bold text-[#7c5838]">
                      Habitat: {c.habitat}
                    </p>
                    <div className="space-y-1 text-xs font-semibold text-[#3f362c] leading-relaxed border-l-2 border-[#d8604b]/50 pl-2.5">
                      {c.loreLines.map((line, i) => (
                        <p key={i}>{line}</p>
                      ))}
                    </div>
                    <div className="p-2 rounded-lg bg-[#efe6cf] border border-[#2b2622]/25 text-[11px] font-bold text-[#2b2622]">
                      <strong className="text-[#a13b2d]">Weakness Hint:</strong> {c.weaknessHint}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
