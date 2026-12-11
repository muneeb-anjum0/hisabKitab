import { memo, useLayoutEffect, useRef } from 'react';
import { money } from '../../lib/currency';

const DURATION = 450;

function AnimatedMoney({ value }) {
  const number = Number(value);
  const target = Number.isFinite(number) ? Math.sign(number) * Math.round(Math.abs(number)) : 0;
  const displayed = useRef(target);
  const text = useRef(null);

  useLayoutEffect(() => {
    const node = text.current;
    const from = displayed.current;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame;
    const finish = () => {
      cancelAnimationFrame(frame);
      displayed.current = target;
      node.textContent = money(target);
    };
    if (motion.matches || from === target) {
      finish();
      return undefined;
    }

    // Continue from the visible amount if another update interrupts this count.
    node.textContent = money(from);
    const started = performance.now();
    const tick = (now) => {
      const progress = Math.min(1, Math.max(0, (now - started) / DURATION));
      const eased = 1 - (1 - progress) ** 3;
      const next = progress === 1 ? target : Math.round(from + (target - from) * eased);
      displayed.current = next;
      node.textContent = money(next);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    const preferenceChanged = () => {
      if (motion.matches) finish();
    };
    motion.addEventListener('change', preferenceChanged);
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      motion.removeEventListener('change', preferenceChanged);
    };
  }, [target]);

  return (
    <span className="animated-money">
      <span ref={text} aria-hidden="true">
        {money(target)}
      </span>
      <span className="animated-money-accessible">{money(target)}</span>
    </span>
  );
}

export default memo(AnimatedMoney);
