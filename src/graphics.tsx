import type { ScenarioId } from './mission-types';
import gridHero from './assets/grid-hero.jpg';
import gulfCoastImage from './assets/scenario-gulf-coast.jpg';
import substationImage from './assets/scenario-substation.jpg';
import chemicalSpillImage from './assets/scenario-chemical-spill.jpg';

const SCENARIO_IMAGES: Record<ScenarioId, string> = {
  gulf_coast_cascade: gulfCoastImage,
  substation_intrusion: substationImage,
  chemical_spill_blackout: chemicalSpillImage,
};

export function GridMapImage() {
  return <img className="city-photo" src={gridHero} alt="" aria-hidden="true" draggable={false} />;
}

export function ScenarioImage({ id }: { id: ScenarioId }) {
  const src = SCENARIO_IMAGES[id] ?? SCENARIO_IMAGES.gulf_coast_cascade;
  return <img className="scenario-photo" src={src} alt="" aria-hidden="true" draggable={false} />;
}

function DeviceGlyphs({ dim = false }: { dim?: boolean }) {
  return (
    <g opacity={dim ? 0.28 : 1}>
      <rect x="304" y="20" width="16" height="26" rx="3" fill="#10222d" stroke="#3d6375" strokeWidth="1.2" />
      <line x1="309" y1="41" x2="315" y2="41" stroke="#3d6375" strokeWidth="1.2" strokeLinecap="round" />
      <rect x="334" y="26" width="26" height="19" rx="2" fill="#10222d" stroke="#3d6375" strokeWidth="1.2" />
      <path d="M330 62 h28 v10 h4 l-5 4 h-26 l-5 -4 h4 z" fill="#10222d" stroke="#3d6375" strokeWidth="1.2" />
    </g>
  );
}

export function ClassroomNetworkGraphic({ lanEnabled }: { lanEnabled: boolean }) {
  return (
    <svg className="classroom-graphic" viewBox="0 0 420 92" role="img" aria-label={lanEnabled ? 'This computer shares the app with nearby devices over the classroom network' : 'Only this computer can connect; other devices are blocked'}>
      <rect width="420" height="92" rx="4" fill="#0a141b" />
      <g stroke="rgba(96,150,170,.1)" strokeWidth=".6">
        {[23, 46, 69].map((y) => <line key={y} x1="0" y1={y} x2="420" y2={y} />)}
        {[60, 120, 180, 240, 300, 360].map((x) => <line key={x} x1={x} y1="0" x2={x} y2="92" />)}
      </g>

      <g transform="translate(66 36)">
        <rect x="-27" y="-19" width="54" height="35" rx="2.5" fill="#10222d" stroke="#00cfe8" strokeWidth="1.4" />
        <path d="M-9 23 h18 M-4 16 V23 M4 16 V23" stroke="#3d6375" strokeWidth="1.4" fill="none" />
        <rect x="-19" y="-11" width="16" height="3" fill="rgba(0,207,232,.5)" />
        <rect x="-19" y="-4" width="26" height="3" fill="rgba(0,207,232,.28)" />
        <rect x="-19" y="3" width="12" height="3" fill="rgba(0,207,232,.4)" />
        <rect x="8" y="-11" width="11" height="17" rx="1.5" fill="#0c1a22" stroke="rgba(0,207,232,.4)" strokeWidth="1" />
      </g>
      <text x="66" y="79" textAnchor="middle">THIS COMPUTER</text>

      {lanEnabled ? (
        <>
          <g stroke="rgba(0,207,232,.6)" strokeWidth="1.2" fill="none">
            <path d="M96 36 H172" />
            <path d="M226 34 C262 20 274 22 302 30" />
            <path d="M228 38 C258 38 298 36 332 36" />
            <path d="M224 44 C252 54 286 58 328 60" />
          </g>
          <path d="M96 36 H172" stroke="#cbfaff" strokeWidth="1.2" pathLength={100} className="city-flow" fill="none" />
          <g transform="translate(200 40)">
            <circle r="24" fill="rgba(0,207,232,.1)" stroke="rgba(0,207,232,.55)" strokeWidth="1.4" />
            <path d="M-11 -2 a15 15 0 0 1 22 0" fill="none" stroke="#00d6ef" strokeWidth="2" strokeLinecap="round" />
            <path d="M-6 5 a8 8 0 0 1 12 0" fill="none" stroke="#00d6ef" strokeWidth="2" strokeLinecap="round" />
            <circle cy="11" r="2" fill="#00d6ef" />
            <g transform="translate(20 -20)">
              <rect x="-6" y="-2" width="12" height="9" rx="1.5" fill="#0c1a22" stroke="#f6c15a" strokeWidth="1.3" />
              <path d="M-3 -2 V-4.5 a3 3 0 0 1 6 0 V-2" fill="none" stroke="#f6c15a" strokeWidth="1.3" />
            </g>
          </g>
          <text x="200" y="79" textAnchor="middle">CLASSROOM NETWORK</text>
          <DeviceGlyphs />
        </>
      ) : (
        <>
          <line x1="150" y1="8" x2="150" y2="84" stroke="rgba(126,158,174,.4)" strokeDasharray="3 4" strokeWidth="1.2" />
          <line x1="98" y1="36" x2="184" y2="36" stroke="rgba(126,158,174,.4)" strokeDasharray="4 4" strokeWidth="1.2" />
          <g transform="translate(222 38)">
            <circle r="17" fill="rgba(226,81,91,.12)" stroke="#e2515b" strokeWidth="1.4" />
            <path d="M-5.5 -5.5 L5.5 5.5 M5.5 -5.5 L-5.5 5.5" stroke="#f08a90" strokeWidth="2" strokeLinecap="round" />
          </g>
          <text x="222" y="74" textAnchor="middle" fill="#d9757b">OTHER DEVICES BLOCKED</text>
          <DeviceGlyphs dim />
        </>
      )}
      <text x="390" y="79" textAnchor="middle">GUESTS</text>
    </svg>
  );
}
