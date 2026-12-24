import { Canvas } from '@react-three/fiber';
import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { NeutralToneMapping } from 'three';
import { isInside, useOffice, useReducedMotion, useTexts } from '../client';
import { Keyboard } from './camera/Keyboard';
import { OnFoot } from './camera/OnFoot';
import { Pointer } from './camera/Pointer';
import { Rig } from './camera/Rig';
import { Shots, type Shot } from './camera/Shots';
import { Hints } from './overlay/Hints';
import styles from './overlay/overlay.module.css';
import { Placement } from './overlay/Placement';
import { Tags } from './overlay/Tags';
import { QUALITY } from './quality';
import { Boards } from './scene/Boards';
import { Equipment } from './scene/Equipment';
import { LOOKS } from './scene/looks';
import { Monitor } from './scene/Monitor';
import { People } from './scene/People';
import { Stage } from './scene/Stage';
import { officeTexts } from './texts';
import { createWorld } from './world';

export type { Shot };

export interface OfficeViewProps {
  /**
   * On the landing page: something to look at, and the page says what is seen. No keyboard, no walking, the page
   * keeps scrolling, and the office stands on the colour of the page.
   */
  shot?: Shot;
  /** With `shot`: the first picture is on the screen. */
  onDrawn?: () => void;
}

export default function OfficeView(props: OfficeViewProps) {
  const [available] = useState(hasWebGL);
  const preview = props.shot !== undefined;
  return available ? (
    <Guard fallback={<Message reason="failed" preview={preview} />}>
      <Office {...props} />
    </Guard>
  ) : (
    <Message reason="noWebGL" preview={preview} />
  );
}

function Office({ shot, onDrawn = () => {} }: OfficeViewProps) {
  const preview = shot !== undefined;
  const t = useTexts(officeTexts);
  const theme = useOffice((state) => state.settings.theme);
  const quality = QUALITY[useOffice((state) => state.settings.quality)];
  const still = useReducedMotion();
  const [world] = useState(createWorld);
  const [facing, setFacing] = useState<string | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const watched = useWatched(frame);
  const [middle, edge] = LOOKS[theme].backdrop;

  return (
    <div
      ref={frame}
      className={`${styles.office} ${preview ? styles.preview : ''} ${still ? styles.still : ''}`}
      style={preview ? undefined : { background: `radial-gradient(circle at 50% 42%, ${middle}, ${edge} 80%)` }}
    >
      <Canvas
        shadows="percentage"
        dpr={[1, quality.pixels]}
        frameloop={watched ? 'always' : 'never'}
        gl={{ toneMapping: NeutralToneMapping, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => {
          const { domElement } = gl;
          domElement.setAttribute('role', 'img');
          domElement.setAttribute('aria-label', t(preview ? 'canvas.preview' : 'canvas.label'));
          // A click brings the arrow keys here. No stop for Tab: the camera buttons do the same and more.
          if (!preview) domElement.tabIndex = -1;
        }}
      >
        {!preview && <OnFoot world={world} onFacing={setFacing} />}
        {!preview && <Pointer world={world} />}
        {shot ? <Shots world={world} shot={shot} onDrawn={onDrawn} /> : <Rig world={world} />}
        <People world={world} />
        <Equipment theme={theme} world={world} />
        <Stage theme={theme} quality={quality} world={world} />
        <Boards theme={theme} />
        <Monitor world={world} />
        <Placement world={world} />
      </Canvas>
      {shot?.of !== 'screen' && <Tags world={world} quiet={shot?.quiet} />}
      {!preview && <Hints world={world} facing={facing} />}
      {!preview && <Keyboard world={world} area={frame} />}
    </div>
  );
}

/** Whether anybody can see the office. Otherwise it does not move or draw. */
function useWatched(element: React.RefObject<HTMLElement | null>): boolean {
  const [inView, setInView] = useState(true);
  const [awake, setAwake] = useState(!document.hidden);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setInView(entry!.isIntersecting));
    observer.observe(element.current!);
    const change = () => setAwake(!document.hidden);
    document.addEventListener('visibilitychange', change);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', change);
    };
  }, [element]);
  return inView && awake;
}

function hasWebGL(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return gl !== null;
}

function Message({ reason, preview }: { reason: 'noWebGL' | 'failed'; preview: boolean }) {
  const t = useTexts(officeTexts);
  // There is nothing to walk in, and the interface would wait for the user to come out.
  const inside = useOffice((state) => isInside(state.camera));
  const leave = useOffice((state) => state.leave);
  useEffect(() => {
    if (inside) leave();
  }, [inside, leave]);
  return (
    <div className={`${styles.message} ${preview ? styles.preview : ''}`} role="status">
      <strong>{t(`${reason}.title`)}</strong>
      <p>
        {t(`${reason}.body`)} {!preview && t('list.works')}
      </p>
    </div>
  );
}

/** Whatever goes wrong in 3D stays in 3D: the page around it goes on working. */
class Guard extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
