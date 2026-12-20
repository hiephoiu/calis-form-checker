interface PostureGuideSvgProps {
  exerciseId: string;
  compact?: boolean;
}

export function PostureGuideSvg({ exerciseId, compact = false }: PostureGuideSvgProps) {
  const cameraLabel =
    exerciseId === 'side-plank' ? 'Cam chính diện' : 'Cam ngang 90°';

  const renderPose = () => {
    switch (exerciseId) {
      case 'pushup':
        return (
          <>
            {/* Floor */}
            <line x1="20" y1="115" x2="220" y2="115" stroke="#334155" strokeWidth="2" />
            {/* Straight alignment line */}
            <line x1="65" y1="68" x2="188" y2="110" stroke="#10B981" strokeWidth="3.5" strokeLinecap="round" />
            {/* Arm */}
            <line x1="68" y1="70" x2="68" y2="115" stroke="#E2E8F0" strokeWidth="4" strokeLinecap="round" />
            {/* Head */}
            <circle cx="52" cy="60" r="8" fill="#10B981" />
            {/* Hip marker */}
            <circle cx="126" cy="89" r="5" fill="#F8FAFC" />
            {/* Sag fault arc */}
            <path d="M 85 78 Q 126 112 168 104" fill="none" stroke="#EF4444" strokeWidth="2" strokeDasharray="4 4" />
            <text x="126" y="109" textAnchor="middle" fill="#FCA5A5" fontSize="9" fontWeight="700">
              Tránh võng
            </text>
          </>
        );
      case 'plank':
        return (
          <>
            <line x1="20" y1="115" x2="220" y2="115" stroke="#334155" strokeWidth="2" />
            <line x1="64" y1="84" x2="190" y2="112" stroke="#10B981" strokeWidth="3.5" strokeLinecap="round" />
            {/* Forearm */}
            <polyline points="68,85 68,113 52,113" fill="none" stroke="#E2E8F0" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="50" cy="76" r="8" fill="#10B981" />
            <circle cx="128" cy="98" r="5" fill="#F8FAFC" />
            <path d="M 86 90 Q 128 118 172 108" fill="none" stroke="#EF4444" strokeWidth="2" strokeDasharray="4 4" />
            <text x="128" y="112" textAnchor="middle" fill="#FCA5A5" fontSize="9" fontWeight="700">
              Không sệ hông
            </text>
          </>
        );
      case 'squat':
        return (
          <>
            <line x1="20" y1="122" x2="220" y2="122" stroke="#334155" strokeWidth="2" />
            {/* Upright torso */}
            <line x1="126" y1="42" x2="104" y2="82" stroke="#10B981" strokeWidth="4" strokeLinecap="round" />
            {/* Thigh & shin */}
            <polyline points="104,82 142,84 142,122" fill="none" stroke="#E2E8F0" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="132" cy="30" r="8" fill="#10B981" />
            {/* Parallel guide */}
            <line x1="88" y1="84" x2="162" y2="84" stroke="#38BDF8" strokeWidth="1.5" strokeDasharray="3 3" />
            <text x="168" y="87" fill="#7DD3FC" fontSize="9">~90°</text>
            {/* Excessive forward lean warning */}
            <line x1="104" y1="82" x2="148" y2="48" stroke="#EF4444" strokeWidth="2" strokeDasharray="4 4" />
            <text x="172" y="46" textAnchor="middle" fill="#FCA5A5" fontSize="9" fontWeight="700">
              Tránh đổ lưng
            </text>
          </>
        );
      case 'wall-sit':
        return (
          <>
            {/* Wall + Floor */}
            <line x1="78" y1="20" x2="78" y2="122" stroke="#64748B" strokeWidth="3" />
            <line x1="78" y1="122" x2="210" y2="122" stroke="#334155" strokeWidth="2" />
            {/* Torso flat on wall */}
            <line x1="86" y1="46" x2="86" y2="86" stroke="#10B981" strokeWidth="4" strokeLinecap="round" />
            {/* 90-90 legs */}
            <polyline points="86,86 128,86 128,122" fill="none" stroke="#E2E8F0" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="88" cy="32" r="8" fill="#10B981" />
            <text x="142" y="84" fill="#7DD3FC" fontSize="10" fontWeight="700">90°</text>
            <line x1="86" y1="86" x2="112" y2="44" stroke="#EF4444" strokeWidth="2" strokeDasharray="4 4" />
            <text x="146" y="44" textAnchor="middle" fill="#FCA5A5" fontSize="9" fontWeight="700">
              Áp sát tường
            </text>
          </>
        );
      case 'side-plank':
        return (
          <>
            <line x1="20" y1="115" x2="220" y2="115" stroke="#334155" strokeWidth="2" />
            <line x1="65" y1="74" x2="188" y2="111" stroke="#10B981" strokeWidth="4" strokeLinecap="round" />
            <line x1="72" y1="77" x2="72" y2="115" stroke="#E2E8F0" strokeWidth="4" strokeLinecap="round" />
            <circle cx="52" cy="67" r="8" fill="#10B981" />
            <circle cx="126" cy="92" r="5" fill="#F8FAFC" />
            <path d="M 88 84 Q 126 116 170 106" fill="none" stroke="#EF4444" strokeWidth="2" strokeDasharray="4 4" />
            <text x="128" y="110" textAnchor="middle" fill="#FCA5A5" fontSize="9" fontWeight="700">
              Không sệ hông
            </text>
          </>
        );
      case 'split-squat':
        return (
          <>
            <line x1="20" y1="122" x2="220" y2="122" stroke="#334155" strokeWidth="2" />
            {/* Vertical torso */}
            <line x1="118" y1="36" x2="118" y2="78" stroke="#10B981" strokeWidth="4" strokeLinecap="round" />
            {/* Front leg */}
            <polyline points="118,78 156,82 156,122" fill="none" stroke="#E2E8F0" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
            {/* Back leg */}
            <polyline points="118,78 106,112 72,118" fill="none" stroke="#94A3B8" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="118" cy="24" r="8" fill="#10B981" />
            <line x1="118" y1="78" x2="146" y2="38" stroke="#EF4444" strokeWidth="2" strokeDasharray="4 4" />
            <text x="172" y="38" textAnchor="middle" fill="#FCA5A5" fontSize="9" fontWeight="700">
              Giữ thẳng lưng
            </text>
          </>
        );
      case 'glute-bridge':
        return (
          <>
            <line x1="20" y1="115" x2="220" y2="115" stroke="#334155" strokeWidth="2" />
            {/* Straight shoulder-hip-knee */}
            <line x1="60" y1="108" x2="148" y2="72" stroke="#10B981" strokeWidth="4" strokeLinecap="round" />
            <line x1="148" y1="72" x2="170" y2="115" stroke="#E2E8F0" strokeWidth="4" strokeLinecap="round" />
            <circle cx="48" cy="105" r="7" fill="#10B981" />
            <path d="M 60 108 Q 108 42 148 72" fill="none" stroke="#EF4444" strokeWidth="2" strokeDasharray="4 4" />
            <text x="108" y="54" textAnchor="middle" fill="#FCA5A5" fontSize="9" fontWeight="700">
              Không ưỡn cao
            </text>
          </>
        );
      case 'bird-dog':
        return (
          <>
            <line x1="20" y1="115" x2="220" y2="115" stroke="#334155" strokeWidth="2" />
            {/* Neutral torso + extended arm & leg */}
            <line x1="48" y1="72" x2="192" y2="72" stroke="#10B981" strokeWidth="4" strokeLinecap="round" />
            {/* Supporting arm & knee */}
            <line x1="92" y1="72" x2="92" y2="115" stroke="#E2E8F0" strokeWidth="3.5" strokeLinecap="round" />
            <polyline points="146,72 146,112 162,112" fill="none" stroke="#E2E8F0" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="80" cy="64" r="7" fill="#10B981" />
            {/* Leg kicked too high warning */}
            <line x1="146" y1="72" x2="190" y2="42" stroke="#EF4444" strokeWidth="2" strokeDasharray="4 4" />
            <text x="182" y="34" textAnchor="middle" fill="#FCA5A5" fontSize="9" fontWeight="700">
              Chỉ ngang hông
            </text>
          </>
        );
      case 'chinup':
      default:
        return (
          <>
            {/* Bar */}
            <line x1="88" y1="20" x2="148" y2="20" stroke="#94A3B8" strokeWidth="4" strokeLinecap="round" />
            {/* Arms */}
            <line x1="118" y1="20" x2="118" y2="46" stroke="#E2E8F0" strokeWidth="4" strokeLinecap="round" />
            {/* Upright body */}
            <line x1="118" y1="46" x2="118" y2="116" stroke="#10B981" strokeWidth="4" strokeLinecap="round" />
            <circle cx="118" cy="34" r="7" fill="#10B981" />
            {/* Kipping arc warning */}
            <path d="M 118 82 Q 152 96 164 114" fill="none" stroke="#EF4444" strokeWidth="2" strokeDasharray="4 4" />
            <text x="172" y="96" textAnchor="middle" fill="#FCA5A5" fontSize="9" fontWeight="700">
              Không vung chân
            </text>
            <text x="64" y="42" textAnchor="middle" fill="#FCD34D" fontSize="9" fontWeight="700">
              Vai xa tai
            </text>
          </>
        );
    }
  };

  return (
    <div
      className={`mx-auto w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-900/90 ${
        compact ? 'max-w-[230px] p-2' : 'max-w-[300px] p-3'
      }`}
    >
      <svg viewBox="0 0 240 132" className="h-auto w-full" aria-label={`Minh họa tư thế ${exerciseId}`}>
        {renderPose()}
        {/* Camera icon indicator */}
        <g transform="translate(10, 10)">
          <rect x="0" y="0" width="84" height="18" rx="5" fill="#0F172A" stroke="#38BDF8" strokeWidth="1" />
          <circle cx="11" cy="9" r="3.5" fill="#38BDF8" />
          <text x="19" y="12.5" fill="#BAE6FD" fontSize="9" fontWeight="600">
            {cameraLabel}
          </text>
        </g>
      </svg>
    </div>
  );
}
