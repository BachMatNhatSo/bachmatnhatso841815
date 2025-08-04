

import React from 'react';
import { CharacterStats, CharacterStat } from '../../types';

interface CharacterSheetProps {
    stats: CharacterStats;
}

const StatItem: React.FC<{ label: string; stat: CharacterStat }> = ({ label, stat }) => (
    <div className="flex justify-between items-baseline py-2 px-3 odd:bg-white/5">
        <span className="text-sm font-semibold text-[#a08cb6] truncate" title={label}>{label}</span>
        <div className="flex items-baseline ml-2 text-right">
            <span className="text-base font-bold text-white">{String(stat.value)}</span>
            {stat.duration && (
                <span className="text-xs font-mono text-cyan-400 ml-2">({stat.duration} lượt)</span>
            )}
        </div>
    </div>
);

const CharacterSheet: React.FC<CharacterSheetProps> = ({ stats }) => {
    return (
        <div>
            <h2 className="text-xl font-bold text-center text-white p-4 border-b-2 border-[#3a2d47] flex-shrink-0" style={{textShadow: '0 0 5px rgba(224, 37, 133, 0.7)'}}>
                Thông Tin Nhân Vật
            </h2>
            <div className="p-2">
                <div className="space-y-1">
                    {Object.entries(stats).map(([key, stat]) => (
                         <StatItem key={key} label={key} stat={stat} />
                    ))}
                </div>
            </div>
        </div>
    );
};

export default CharacterSheet;