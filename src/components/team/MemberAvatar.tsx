/**
 * MemberAvatar — a member's initial on a tinted square. The tint is
 * derived from the name so a member keeps its colour everywhere.
 */

const HUES = [160, 200, 260, 30, 330, 90, 0, 220];

function hueOf(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return HUES[h % HUES.length]!;
}

export function MemberAvatar(props: { name: string; size?: 'sm' | 'md' }) {
  const initial = () => (props.name.trim()[0] ?? '?').toUpperCase();
  const hue = () => hueOf(props.name);
  return (
    <span
      class="flex-shrink-0 rounded-lg flex items-center justify-center font-semibold"
      classList={{
        'w-9 h-9 text-base': (props.size ?? 'md') === 'md',
        'w-6 h-6 text-[11px]': props.size === 'sm',
      }}
      style={{
        background: `hsl(${hue()} 70% 50% / 0.12)`,
        border: `1px solid hsl(${hue()} 70% 55% / 0.4)`,
        color: `hsl(${hue()} 80% 75%)`,
      }}
      aria-hidden="true"
    >{initial()}</span>
  );
}

export default MemberAvatar;
