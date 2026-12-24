import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { NeutralToneMapping } from 'three';
import { THEMES, type Theme } from '../../src/client/themes';
import { STILL_MARGIN, VIEWS } from '../../src/landing/stops';
import { Shots } from '../../src/office/camera/Shots';
import { QUALITY } from '../../src/office/quality';
import { Boards } from '../../src/office/scene/Boards';
import { Equipment } from '../../src/office/scene/Equipment';
import { Stage } from '../../src/office/scene/Stage';
import { createWorld } from '../../src/office/world';
import '../../src/ui/base.css';

/*
 * Takes the pictures in src/landing/stills: the opening view of the landing page with nobody in it, one per theme.
 * Needed again whenever the office or that view looks different. Run `npm run dev`, open /tools/stills/index.html,
 * wait for six links and save each file.
 */

// The pictures serve every language, so nothing but the name of the program is written on the walls.
const { fillText } = CanvasRenderingContext2D.prototype;
CanvasRenderingContext2D.prototype.fillText = function (text, ...at) {
  if (text === 'Officommand') fillText.call(this, text, ...at);
};

/** How much more than the view is drawn. The picture is cut out of it. */
const AROUND = 1.323;
const WIDTH = 1400;
const MOST_BYTES = 78_000;

const { size } = VIEWS.opening;
const world = createWorld();
const shot = {
  ...VIEWS.opening,
  size: [size[0] * AROUND, size[1] * AROUND],
  agentIds: [],
  box: [0, 0, 1, 1],
  quiet: true,
} as const;

function Exposure({ theme, onTaken }: { theme: Theme; onTaken: (picture: Blob) => void }) {
  const { gl, advance } = useThree();
  useEffect(() => {
    const take = async () => {
      // A whole frame, because the chairs are only put in their places by one.
      advance(performance.now());
      const from = gl.domElement;
      const [width, height] = [from.width, from.height].map((all) => (all * STILL_MARGIN) / AROUND) as [number, number];
      const picture = document.createElement('canvas');
      picture.width = WIDTH;
      picture.height = Math.round((WIDTH * size[1]) / size[0]);
      const brush = picture.getContext('2d')!;
      brush.imageSmoothingQuality = 'high';
      const [left, top] = [(from.width - width) / 2, (from.height - height) / 2];
      brush.drawImage(from, left, top, width, height, 0, 0, picture.width, picture.height);
      let blob: Blob;
      let quality = 0.86;
      do {
        blob = await new Promise((done) => picture.toBlob((made) => done(made!), 'image/webp', quality));
        quality -= 0.04;
      } while (blob.size > MOST_BYTES);
      onTaken(blob);
    };
    // Fonts, shadows and lamps are there by then.
    const timer = setTimeout(() => void take(), 2500);
    return () => clearTimeout(timer);
  }, [gl, advance, theme, onTaken]);
  return null;
}

function Studio() {
  const [pictures, setPictures] = useState<string[]>([]);
  const [add] = useState(() => (picture: Blob) => setPictures((all) => [...all, URL.createObjectURL(picture)]));
  const [drawn, setDrawn] = useState(false);
  const theme = THEMES[pictures.length];
  return (
    <>
      {theme && (
        <Canvas shadows="percentage" dpr={2.5} gl={{ toneMapping: NeutralToneMapping }}>
          <Shots world={world} shot={shot} onDrawn={() => setDrawn(true)} />
          <Equipment theme={theme} world={world} />
          <Stage theme={theme} quality={QUALITY.medium} world={world} />
          <Boards theme={theme} />
          {drawn && <Exposure theme={theme} onTaken={add} />}
        </Canvas>
      )}
      {pictures.map((picture, i) => (
        <p key={picture}>
          <a href={picture} download={`${THEMES[i]}.webp`}>
            {THEMES[i]}.webp
          </a>
        </p>
      ))}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<Studio />);
