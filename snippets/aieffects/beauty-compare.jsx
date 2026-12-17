import React, {useEffect, useRef, useState} from 'react';

const styles = `
.beauty-compare {
  position: relative;
  isolation: isolate;
  max-width: 100%;
  overflow: hidden;
  border-radius: 12px;
  background: #262626;
  color: white;
  user-select: none;
  container-type: inline-size;
}
.beauty-compare button {
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  color: inherit;
  font: inherit;
  border: none;
  padding: 0;
  margin: 0;
  background: transparent;
}
.beauty-compare button:focus-visible, .beauty-compare input:focus-visible {
  outline: 2px solid white;
  outline-offset: -4px;
}
.beauty-compare .bc-image {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  border-radius: 0;
  object-fit: cover;
  pointer-events: none;
}
.beauty-compare .bc-original {
  position: relative;
  display: block;
  height: auto;
}
.beauty-compare .bc-pill {
  position: absolute;
  top: 12px;
  padding: 5px 12px;
  background: rgb(0 0 0 / 58%);
  border-radius: 20px;
  pointer-events: none;
}
.beauty-compare button.bc-pill {
  pointer-events: auto;
  gap: 24px;
  height: 30px;
}
.beauty-compare .bc-switch {
  width: 30px;
  padding: 2px;
  box-sizing: border-box;
  border-radius: 12px;
  background: #989898;
}
.beauty-compare .bc-switch::before {
  content: '';
  display: block;
  width: 14px;
  height: 14px;
  background: white;
  border-radius: 50%;
}
.beauty-compare [aria-checked=true] .bc-switch { background: #3478f6; }
.beauty-compare [aria-checked=true] .bc-switch::before { transform: translateX(12px); }
.beauty-compare .bc-line {
  position: absolute;
  z-index: 1;
  inset-block: 0;
  width: 1px;
  background: #fffd;
  box-shadow: 0 0 3px #0004;
  pointer-events: none;
}
.beauty-compare .bc-line::before {
  content: '◀  ▶';
  white-space: pre;
  font-size: 10px;
  position: absolute;
  top: 50%;
  transform: translate(-50%, -50%);
  text-shadow: 0 1px 4px #0008;
}
.beauty-compare .bc-range {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  appearance: none;
  background: transparent;
  cursor: ew-resize;
  touch-action: pan-y;
  direction: ltr;
}
.beauty-compare .bc-range::-webkit-slider-thumb {
  appearance: none;
  width: 1px;
  height: 100%;
  background: transparent;
}
.beauty-compare .bc-range::-moz-range-thumb {
  width: 1px;
  border: 0;
  background: transparent;
}
.beauty-compare .bc-options {
  position: absolute;
  inset: auto 0 0;
  display: flex;
  gap: clamp(6px, 1.6cqw, 14px);
  overflow-x: auto;
  padding: 4px 12px clamp(8px, 1.6cqw, 16px);
  scrollbar-width: thin;
}
.beauty-compare .bc-option {
  position: relative;
  flex: none;
  width: clamp(46px, 8cqw, 68px);
  aspect-ratio: 1;
  border-radius: 8px;
  overflow: hidden;
  box-shadow: 0 1px 6px #0002;
}
.beauty-compare .bc-option:first-child { margin-left: auto; }
.beauty-compare .bc-option:last-child { margin-right: auto; }
.beauty-compare .bc-option[aria-pressed=true] { box-shadow: 0 0 0 2px white; }
.beauty-compare .bc-option span {
  position: absolute;
  inset: auto 0 0;
  padding: 14px 0 4px;
  background: linear-gradient(transparent, #000a);
  font-size: clamp(10px, 1.55cqw, 12px);
}
`;

function Slider({autoPlay, beforeLabel, afterLabel, before, foreground, children}) {
  const [position, setPosition] = useState(50);
  const [playing, setPlaying] = useState(false);
  const [hovering, setHovering] = useState(false);

  const frame = useRef(null);

  function followMouse(event) {
    if (event.pointerType !== 'mouse') return;
    const {left, width} = event.currentTarget.getBoundingClientRect();
    if (!width) return;
    // Stop the queued tick before it can overwrite the first mouse position.
    cancelAnimationFrame(frame.current);
    setHovering(true);
    setPosition(Math.max(0, Math.min(100, (event.clientX - left) * 100 / width)));
  }

  useEffect(() => {
    setPlaying(autoPlay && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, [autoPlay]);

  useEffect(() => {
    if (!playing || hovering) return;
    // Start at the current split and ease into each turn.
    const phase = Math.asin(position / 50 - 1);
    const start = performance.now();
    function tick(time) {
      setPosition(50 + 50 * Math.sin(phase + (time - start) * Math.PI / 4000));
      frame.current = requestAnimationFrame(tick);
    }
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [playing, hovering]);

  return (
    <div style={{position: 'absolute', inset: 0}}
      onPointerEnter={followMouse}
      onPointerMove={followMouse}
      onPointerLeave={() => setHovering(false)}
    >
      <div style={{position: 'absolute', inset: 0, clipPath: `inset(0 ${100 - position}% 0 0)`}}>
        {before}
      </div>
      <div className="bc-line" style={{left: `${position}%`}} />
      {foreground}
      <input className="bc-range" type="range" min="0" max="100" step="1"
        aria-label={`${beforeLabel} / ${afterLabel}`} value={Math.round(position)}
        onPointerDown={(event) => { if (event.pointerType !== 'mouse') setPlaying(false); }}
        onKeyDown={(event) => {
          if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) {
            setPlaying(false);
          }
        }}
        onChange={(event) => {
          if (!hovering) setPlaying(false);
          setPosition(Number(event.target.value));
        }}
      />
      <span className="bc-pill" style={{left: 12}}>{beforeLabel}</span>
      <span className="bc-pill" style={{right: 12}}>{afterLabel}</span>
      {children}
    </div>
  );
}

/**
 * 对比处理前后的图片。提供多组图片时，底部显示可切换的缩略图。
 *
 * @param {object} props
 * @param {Array<{label: string, before: string, after: string, thumbnail?: string}>} props.items
 *   每组包含唯一名称、原图和效果图地址。缩略图默认使用效果图。
 * @param {'slider'|'toggle'|'toggle-overlay'} [props.mode='slider']
 *   slider 用分割线对比左侧原图和右侧效果图，toggle 用开关替换整图，
 *   toggle-overlay 用开关在原图上叠加与原图比例、构图一致的透明效果图。
 * @param {string} [props.label] 开关文字。省略时仅显示开关。
 * @param {string} [props.switchLabel] 兼容旧版的开关文字，优先使用 label。
 * @param {boolean} [props.autoPlay=false] 分割线自动往返，鼠标移入时跟随鼠标，移出后继续。
 * @param {string} [props.foreground] 固定透明前景图地址，切换图片时保持不变。
 * @param {number|string} [props.width='100%'] 宽度，支持像素数值或 CSS 尺寸。
 * @param {number|string} [props.height] 高度，支持像素数值或 CSS 尺寸。
 * @param {string|number} [props.aspectRatio] 未指定高度时的宽高比。叠加模式默认沿用原图比例，
 *   其他模式默认为 696 / 295，最小高度为 180px。
 * @param {string} [props.beforeLabel='处理前'] 分割线左侧角标。
 * @param {string} [props.afterLabel='处理后'] 分割线右侧角标。
 *
 * @example
 * import BeautyCompare from '/snippets/aieffects/beauty-compare.jsx'
 *
 * <BeautyCompare
 *   mode="toggle-overlay"
 *   label="人脸检测"
 *   items={[
 *     {label: '人脸检测', before: '/images/face.webp', after: '/images/face-mark.png'}
 *   ]}
 * />
 */
export default function BeautyCompare({
  items = [], mode = 'slider', label, autoPlay = false, foreground,
  width = '100%', height, aspectRatio,
  beforeLabel = '处理前', afterLabel = '处理后', switchLabel,
}) {
  const [index, setIndex] = useState(0);
  const [enabled, setEnabled] = useState(true);
  const selected = items[index] ? index : 0;
  const item = items[selected];
  if (!item) return null;

  const isOverlay = mode === 'toggle-overlay';
  const naturalSize = isOverlay && !aspectRatio && (height == null || height === 'auto');
  const switchText = label ?? switchLabel;
  const before = <img key={item.before} className={naturalSize ? 'bc-image bc-original' : 'bc-image'} src={item.before} alt={`${item.label} · ${beforeLabel}`} />;
  const after = <img key={item.after} className="bc-image" src={item.after} alt={`${item.label} · ${afterLabel}`} />;
  const fixedForeground = foreground && <img className="bc-image" src={foreground} alt="" />;

  const options = items.length > 1 && (
    <div className="bc-options">
      {items.map(({label, thumbnail, after}, i) => (
        <button key={label} type="button" className="bc-option" aria-pressed={selected === i}
          onClick={() => setIndex(i)}>
          <img className="bc-image" src={thumbnail || after} alt="" />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );

  return (
    <div className="beauty-compare" style={{
      width, height, aspectRatio: isOverlay ? aspectRatio : aspectRatio ?? '696 / 295',
      minHeight: !isOverlay && (height == null || height === 'auto') ? 180 : undefined,
      fontSize: 12, lineHeight: 1.3,
    }}>
      {/* React 18 escapes quotes in style text during SSR. Only use static CSS here. */}
      <style dangerouslySetInnerHTML={{__html: styles}} />
      {mode === 'toggle' || isOverlay ? (
        <>
          {(isOverlay || !enabled) && before}
          {enabled && after}
          {fixedForeground}
          <button className="bc-pill" type="button" role="switch" aria-checked={enabled}
            aria-label={switchText || item.label || '切换效果'}
            style={{right: 12}} onClick={() => setEnabled(!enabled)}>
            {switchText}<span className="bc-switch" />
          </button>
          {options}
        </>
      ) : (
        <>
          {after}
          <Slider autoPlay={autoPlay} beforeLabel={beforeLabel} afterLabel={afterLabel}
            before={before} foreground={fixedForeground}>
            {options}
          </Slider>
        </>
      )}
    </div>
  );
}
