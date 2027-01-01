import { useEffect, useRef, useState } from 'preact/hooks';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { normaliseBarcode, type FoodItem } from '../core/food';
import { scan } from '../pending';
import { Icon, Sheet, toast } from './kit';
import { useMounted } from './food';

// Served with the app, not from a CDN, so scanning works offline.
prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) } });

type Problem = 'denied' | 'none' | null;

export function Scanner({ onClose, onFood, onMissing }: { onClose: () => void; onFood: (f: FoodItem) => void; onMissing: (barcode: string, name: string, brand: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const track = useRef<MediaStreamTrack | null>(null);
  const busy = useRef(false);
  const mounted = useMounted();
  const [problem, setProblem] = useState<Problem>(null);
  const [looking, setLooking] = useState(false);
  const [torch, setTorch] = useState<boolean | null>(null);
  const [typed, setTyped] = useState('');
  const [typedError, setTypedError] = useState(false);

  const handle = async (barcode: string) => {
    if (busy.current) return;
    busy.current = true;
    setLooking(true);
    try {
      const r = await scan(barcode);
      // Closed while looking it up: a found food is saved, so nothing is lost.
      if (!mounted.current) return;
      if (r.kind === 'found') onFood(r.food);
      else if (r.kind === 'queued') {
        toast('No connection. Barcode saved to look up later.');
        onClose();
      } else onMissing(barcode, r.kind === 'incomplete' ? r.name : '', r.kind === 'incomplete' ? r.brand : '');
    } catch {
      toast('That couldn’t be saved. Try again.');
      busy.current = false;
      if (mounted.current) setLooking(false);
    }
  };

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout>;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    let previous = '';

    const look = async () => {
      const v = video.current;
      if (stopped || !v) return;
      if (!busy.current && v.videoWidth && !document.hidden) {
        // Only the framed middle band is read, which is faster and avoids neighbours on a shelf.
        const w = Math.round(v.videoWidth * 0.9);
        const h = Math.round(Math.min(v.videoHeight * 0.5, w * 0.7));
        const scale = Math.min(1, 1280 / w);
        canvas.width = Math.round(w * scale);
        canvas.height = Math.round(h * scale);
        ctx.drawImage(v, (v.videoWidth - w) / 2, (v.videoHeight - h) / 2, w, h, 0, 0, canvas.width, canvas.height);
        try {
          const [hit] = await readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), {
            formats: ['EAN13', 'EAN8', 'UPCA'],
            tryHarder: true,
            maxNumberOfSymbols: 1,
          });
          const code = hit?.isValid ? normaliseBarcode(hit.text) : null;
          // Two matching reads in a row rule out a blurred misread.
          if (code && code === previous && !stopped) void handle(code);
          previous = code ?? previous;
        } catch {
          // A frame that can't be read is skipped.
        }
      }
      timer = setTimeout(() => void look(), 90);
    };

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'NotFoundError');
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        track.current = stream.getVideoTracks()[0];
        if ('torch' in (track.current.getCapabilities?.() ?? {})) setTorch(false);
        video.current!.srcObject = stream;
        await video.current!.play();
        void look();
      } catch (e) {
        if (!stopped) setProblem((e as DOMException).name === 'NotAllowedError' ? 'denied' : 'none');
      }
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const toggleTorch = async () => {
    try {
      await track.current!.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      setTorch(!torch);
    } catch {
      setTorch(null);
    }
  };

  return (
    <Sheet title="Scan barcode" onClose={onClose}>
      {problem ? (
        <p class="note">
          {problem === 'denied'
            ? 'The camera is turned off for this app. Close the app, open it again and choose Allow, or type the number under the barcode.'
            : 'The camera isn’t available. Type the number under the barcode instead.'}
        </p>
      ) : (
        <div class="viewfinder">
          <video ref={video} playsInline muted aria-label="Camera view" />
          <div class="frame" />
          <p role="status">{looking ? 'Looking it up…' : 'Point at the barcode'}</p>
          {torch !== null && (
            <button type="button" class="torch" aria-label="Torch" aria-pressed={torch} onClick={() => void toggleTorch()}><Icon name="torch" /></button>
          )}
        </div>
      )}
      <form
        class="typed"
        onSubmit={(e) => {
          e.preventDefault();
          const code = normaliseBarcode(typed);
          setTypedError(!code);
          if (code) void handle(code);
        }}
      >
        <input inputMode="numeric" autocomplete="off" placeholder="Or type the number" aria-label="Barcode number" value={typed} onInput={(e) => setTyped((e.target as HTMLInputElement).value)} />
        <button class="secondary" disabled={!typed.trim() || looking}>Look up</button>
      </form>
      {typedError && <p class="error" role="alert">That isn’t a valid barcode number. Check the digits.</p>}
    </Sheet>
  );
}
