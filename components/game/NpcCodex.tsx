

import React, { useState } from 'react';
import { NPC, CharacterStat } from '../../types';

interface NpcCodexProps {
    npcs: NPC[];
}

const DetailItem: React.FC<{ label: string; value: string | undefined }> = ({ label, value }) => (
    value ? (
        <div className="py-1.5">
            <p className="text-xs font-semibold text-[#a08cb6]">{label}</p>
            <p className="text-sm text-white">{value}</p>
        </div>
    ) : null
);

const NpcStatItem: React.FC<{ label: string; stat: CharacterStat }> = ({ label, stat }) => (
    <div className="flex justify-between items-baseline py-1 px-2 text-xs odd:bg-black/10 rounded">
        <span className="font-medium text-[#c5b5dd] truncate" title={label}>{label}</span>
        <div className="flex items-baseline ml-2 text-right">
            <span className="font-semibold text-white">{String(stat.value)}</span>
            {stat.duration && (
                <span className="font-mono text-cyan-400/80 ml-1.5">({stat.duration})</span>
            )}
        </div>
    </div>
);


const NpcEntry: React.FC<{ npc: NPC }> = ({ npc }) => {
    const [isExpanded, setIsExpanded] = useState(false);

    return (
        <div className="bg-black/20 rounded-lg border border-[#3a2d47]/50 overflow-hidden">
            <button
                onClick={() => setIsExpanded(!isExpanded)}
                className="w-full flex justify-between items-center p-3 text-left hover:bg-white/10 transition-colors duration-200"
            >
                <span className="font-bold text-lg text-white">{npc.name}</span>
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    className={`h-5 w-5 text-[#a08cb6] transition-transform duration-300 ${isExpanded ? 'rotate-180' : ''}`}
                    viewBox="0 0 20 20"
                    fill="currentColor"
                >
                    <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                </svg>
            </button>
            {isExpanded && (
                <div className="px-3 pb-3 border-t border-[#3a2d47] animate-fade-in-fast">
                    <DetailItem label="Giới tính" value={npc.gender} />
                    <DetailItem label="Tính cách" value={npc.personality} />
                    <DetailItem label="Mối quan hệ" value={npc.relationship} />
                    <DetailItem label="Trạng thái" value={npc.status} />
                    <DetailItem label="Tương tác cuối" value={npc.lastInteractionSummary} />
                    
                    {npc.stats && Object.keys(npc.stats).length > 0 && (
                        <div className="mt-2 pt-2 border-t border-[#3a2d47]/50">
                             <h4 className="text-sm font-bold text-[#e02585] mb-1">Chỉ số NPC</h4>
                             <div className="space-y-1">
                                {Object.entries(npc.stats).map(([key, stat]) => (
                                    <NpcStatItem key={key} label={key} stat={stat} />
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};


const NpcCodex: React.FC<NpcCodexProps> = ({ npcs }) => {
    return (
        <div className="bg-[#1d1526]/80 rounded-2xl h-full flex flex-col border border-solid border-[#633aab]/70 shadow-[0_0_20px_rgba(99,58,171,0.4)] transition-all duration-300">
            <h2 className="text-xl font-bold text-center text-white p-4 border-b-2 border-[#3a2d47] flex-shrink-0" style={{ textShadow: '0 0 5px rgba(224, 37, 133, 0.7)' }}>
                Hồ Sơ Nhân Vật
            </h2>
            <div className="overflow-y-auto p-2 flex-grow">
                 {npcs.length === 0 ? (
                    <p className="text-center text-sm text-[#a08cb6] p-4">Chưa gặp gỡ nhân vật nào.</p>
                ) : (
                    <div className="space-y-2">
                        {npcs.map((npc) => (
                            <NpcEntry key={npc.id} npc={npc} />
                        ))}
                    </div>
                )}
            </div>
            <style>{`
                @keyframes fade-in-fast {
                    from { opacity: 0; transform: translateY(-5px); }
                    to { opacity: 1; transform: translateY(0); }
                }
                .animate-fade-in-fast {
                    animation: fade-in-fast 0.3s ease-out forwards;
                }
             `}</style>
        </div>
    );
};

export default NpcCodex;