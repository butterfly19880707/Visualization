import React, { useEffect, useRef, useState } from 'react';
import { Mic, Upload, Play, Pause, Square, Music } from 'lucide-react';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioContext, setAudioContext] = useState<AudioContext | null>(null);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [source, setSource] = useState<MediaStreamAudioSourceNode | MediaElementAudioSourceNode | null>(null);
  const [audioElement, setAudioElement] = useState<HTMLAudioElement | null>(null);
  const [mode, setMode] = useState<'mic' | 'file' | null>(null);
  
  const requestRef = useRef<number>();
  const dataArrayRef = useRef<Uint8Array | null>(null);

  // Mandala settings
  const numPetals = 12;
  const baseRadius = 50;

  useEffect(() => {
    if (!analyser || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    dataArrayRef.current = dataArray;

    const draw = () => {
      requestRef.current = requestAnimationFrame(draw);

      analyser.getByteFrequencyData(dataArray);

      // Resize canvas to window size
      const width = window.innerWidth;
      const height = window.innerHeight;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      const centerX = width / 2;
      const centerY = height / 2;

      // Clear with slight trail effect
      ctx.fillStyle = 'rgba(10, 5, 20, 0.2)';
      ctx.fillRect(0, 0, width, height);

      ctx.save();
      ctx.translate(centerX, centerY);

      // Calculate average volume for pulsing effect
      let sum = 0;
      for (let i = 0; i < bufferLength; i++) {
        sum += dataArray[i];
      }
      const avgVolume = sum / bufferLength;
      const pulse = 1 + avgVolume / 256;

      // Draw Mandala
      for (let i = 0; i < numPetals; i++) {
        ctx.save();
        ctx.rotate((i * 2 * Math.PI) / numPetals);
        
        // Draw one petal
        drawPetal(ctx, dataArray, bufferLength, pulse);
        
        // Mirror petal
        ctx.scale(1, -1);
        drawPetal(ctx, dataArray, bufferLength, pulse);
        
        ctx.restore();
      }

      ctx.restore();
    };

    draw();

    return () => {
      if (requestRef.current) {
        cancelAnimationFrame(requestRef.current);
      }
    };
  }, [analyser]);

  const drawPetal = (ctx: CanvasRenderingContext2D, dataArray: Uint8Array, bufferLength: number, pulse: number) => {
    ctx.beginPath();
    ctx.moveTo(baseRadius * pulse, 0);

    const step = Math.floor(bufferLength / 60); // Use a subset of frequencies
    
    for (let i = 0; i < 60; i++) {
      const value = dataArray[i * step];
      const percent = value / 255;
      
      const r = baseRadius * pulse + percent * 200 * pulse;
      const theta = (i / 60) * (Math.PI / numPetals); // Spread across the petal slice
      
      const x = r * Math.cos(theta);
      const y = r * Math.sin(theta);
      
      ctx.lineTo(x, y);
    }

    // Add some color based on frequency
    const hue = (dataArray[10] / 255) * 360;
    const gradient = ctx.createLinearGradient(0, 0, 300, 0);
    gradient.addColorStop(0, `hsla(${hue}, 80%, 50%, 0.8)`);
    gradient.addColorStop(1, `hsla(${(hue + 60) % 360}, 80%, 50%, 0.2)`);

    ctx.strokeStyle = gradient;
    ctx.lineWidth = 2;
    ctx.stroke();
    
    // Fill with slight opacity
    ctx.fillStyle = `hsla(${hue}, 80%, 50%, 0.1)`;
    ctx.fill();
  };

  const initAudio = () => {
    if (!audioContext) {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const anal = ctx.createAnalyser();
      anal.fftSize = 512;
      anal.smoothingTimeConstant = 0.8;
      setAudioContext(ctx);
      setAnalyser(anal);
      return { ctx, anal };
    }
    return { ctx: audioContext, anal: analyser };
  };

  const startMic = async () => {
    try {
      stopAudio();
      const { ctx, anal } = initAudio();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const src = ctx.createMediaStreamSource(stream);
      src.connect(anal);
      setSource(src);
      setMode('mic');
      setIsPlaying(true);
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
    } catch (err) {
      console.error("Error accessing microphone:", err);
      alert("Could not access microphone. Please ensure permissions are granted.");
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    stopAudio();
    const { ctx, anal } = initAudio();
    
    const url = URL.createObjectURL(file);
    const audio = new Audio(url);
    audio.crossOrigin = "anonymous";
    
    const src = ctx.createMediaElementSource(audio);
    src.connect(anal);
    anal.connect(ctx.destination); // Connect to speakers
    
    audio.play();
    
    setAudioElement(audio);
    setSource(src);
    setMode('file');
    setIsPlaying(true);

    audio.onended = () => {
      setIsPlaying(false);
    };
  };

  const togglePlayPause = () => {
    if (mode === 'file' && audioElement) {
      if (isPlaying) {
        audioElement.pause();
      } else {
        audioElement.play();
      }
      setIsPlaying(!isPlaying);
    } else if (mode === 'mic' && audioContext) {
       if (isPlaying) {
         audioContext.suspend();
       } else {
         audioContext.resume();
       }
       setIsPlaying(!isPlaying);
    }
  };

  const stopAudio = () => {
    if (source) {
      source.disconnect();
    }
    if (audioElement) {
      audioElement.pause();
      audioElement.src = '';
    }
    if (mode === 'mic' && source && 'mediaStream' in source) {
      const stream = (source as MediaStreamAudioSourceNode).mediaStream;
      stream.getTracks().forEach(track => track.stop());
    }
    setSource(null);
    setAudioElement(null);
    setIsPlaying(false);
    setMode(null);
  };

  return (
    <div className="relative w-full h-screen bg-[#0a0514] overflow-hidden font-sans text-white">
      {/* Canvas Layer */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full block"
      />

      {/* UI Overlay */}
      <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex flex-col items-center gap-4 z-10">
        
        {!mode ? (
          <div className="flex flex-col items-center gap-6 p-8 rounded-3xl bg-white/5 backdrop-blur-xl border border-white/10 shadow-2xl">
            <div className="text-center space-y-2">
              <h1 className="text-3xl font-light tracking-tight">Mandala Visualizer</h1>
              <p className="text-white/50 text-sm">Select an audio source to begin</p>
            </div>
            
            <div className="flex gap-4">
              <button
                onClick={startMic}
                className="flex flex-col items-center justify-center w-32 h-32 gap-3 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 transition-all hover:scale-105 active:scale-95"
              >
                <Mic className="w-8 h-8 text-emerald-400" />
                <span className="text-sm font-medium">Microphone</span>
              </button>
              
              <label className="flex flex-col items-center justify-center w-32 h-32 gap-3 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 transition-all hover:scale-105 active:scale-95 cursor-pointer">
                <Upload className="w-8 h-8 text-indigo-400" />
                <span className="text-sm font-medium">Upload Audio</span>
                <input
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={handleFileUpload}
                />
              </label>
            </div>
            
            <div className="text-xs text-white/40 max-w-xs text-center mt-2">
              Note: YouTube links cannot be played directly due to browser security restrictions. Please upload an MP3/WAV file or use your microphone.
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-4 p-4 rounded-full bg-white/5 backdrop-blur-xl border border-white/10 shadow-2xl">
            <div className="flex items-center justify-center w-10 h-10 rounded-full bg-white/10">
              {mode === 'mic' ? <Mic className="w-5 h-5 text-emerald-400" /> : <Music className="w-5 h-5 text-indigo-400" />}
            </div>
            
            <div className="h-8 w-px bg-white/10 mx-2" />
            
            <button
              onClick={togglePlayPause}
              className="flex items-center justify-center w-12 h-12 rounded-full bg-white text-black hover:bg-white/90 transition-all active:scale-95"
            >
              {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-1" />}
            </button>
            
            <button
              onClick={stopAudio}
              className="flex items-center justify-center w-12 h-12 rounded-full bg-white/10 hover:bg-white/20 transition-all active:scale-95 text-white"
            >
              <Square className="w-5 h-5 fill-current" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
