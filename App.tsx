import React, { useState, useEffect, Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import { Scene } from './components/Scene';
import { ChartData } from './types';
import { Layers, ChevronDown, MapPin, Activity, RotateCcw, Waves } from 'lucide-react';

// Predefined marine locations
const LOCATIONS = [
  { name: 'Pacific Ocean (Monterey, CA)', lat: 36.6, lon: -122.5, id: 'us-west' },
  { name: 'Atlantic Ocean (Cape Cod, MA)', lat: 41.7, lon: -69.9, id: 'us-east' },
  { name: 'Hawaii (North Shore, Oahu)', lat: 21.6, lon: -158.0, id: 'hi' },
  { name: 'Celtic Sea (Cornwall, UK)', lat: 50.1, lon: -5.5, id: 'uk' },
  { name: 'North Sea (Bergen, NO)', lat: 60.3, lon: 5.3, id: 'no' },
  { name: 'Reykjavik (Iceland)', lat: 64.1, lon: -21.9, id: 'is' },
  { name: 'East China Sea (Okinawa, JP)', lat: 26.3, lon: 127.8, id: 'jp' },
  { name: 'Coral Sea (Gold Coast, AU)', lat: -28.0, lon: 153.4, id: 'au' },
  { name: 'Cape of Good Hope (SA)', lat: -34.3, lon: 18.4, id: 'sa' },
  { name: 'Biarritz (Bay of Biscay, FR)', lat: 43.4, lon: -1.5, id: 'fr' },
];

const FALLBACK_DATA: ChartData = {
  labels: Array.from({ length: 30 }, (_, i) => `Day ${i + 1}`),
  datasets: [
    { 
      label: 'Wave Height', 
      color: '#fbbf24', 
      values: Array.from({ length: 30 }, () => 1.5 + Math.random() * 3.5), 
      speed: 0.9 
    },
  ]
};

const App: React.FC = () => {
  const [key, setKey] = useState(0);
  const [showGrid, setShowGrid] = useState(true);
  const [chartData, setChartData] = useState<ChartData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedLocation, setSelectedLocation] = useState(LOCATIONS[0]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const endDate = new Date();
      const startDate = new Date();
      // Fetch 30 days of data (approx 1 month)
      startDate.setDate(endDate.getDate() - 30);
      const formatDate = (date: Date) => date.toISOString().split('T')[0];
      
      const url = `https://marine-api.open-meteo.com/v1/marine?latitude=${selectedLocation.lat}&longitude=${selectedLocation.lon}&start_date=${formatDate(startDate)}&end_date=${formatDate(endDate)}&daily=wave_height_max&timezone=auto`;

      const response = await fetch(url);
      if (!response.ok) throw new Error('Failed to fetch');

      const json = await response.json();
      
      const newData: ChartData = {
        labels: json.daily.time.map((t: string) => t.slice(5).replace('-', '/')),
        datasets: [
          {
            label: 'Wave Height',
            color: '#fbbf24', // Amber
            values: json.daily.wave_height_max,
            speed: 0.9
          }
        ]
      };

      setChartData(newData);
    } catch (err) {
      console.error(err);
      setChartData(FALLBACK_DATA);
    } finally {
      setLoading(false);
      setKey(prev => prev + 1);
    }
  };

  useEffect(() => {
    fetchData();
  }, [selectedLocation]);

  const handleReplay = () => {
    setKey(prev => prev + 1);
  };

  return (
    <div className="relative w-full h-full bg-slate-950 text-slate-200 font-sans selection:bg-amber-500/30 overflow-hidden">
      
      {/* 3D Scene */}
      <div className="absolute inset-0 z-0">
        <Canvas
          shadows
          dpr={[1, 2]}
          camera={{ position: [5, 6, 18], fov: 45 }}
          gl={{ antialias: false, alpha: false }}
        >
          <Suspense fallback={null}>
            {chartData && <Scene key={key} data={chartData} showGrid={showGrid} />}
          </Suspense>
        </Canvas>
      </div>

      {/* Loading Indicator (Minimal) */}
      {loading && (
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 flex flex-col items-center">
             <div className="w-8 h-8 border-2 border-slate-700 border-t-amber-400 rounded-full animate-spin mb-2"></div>
             <span className="text-[10px] font-mono tracking-widest text-amber-500 uppercase opacity-80">Syncing Satellite...</span>
        </div>
      )}

      {/* UI Overlay */}
      <div className="absolute inset-0 z-10 pointer-events-none p-6 md:p-8 flex flex-col justify-between">
        
        {/* Top Bar: Title & Selector */}
        <div className="flex flex-col md:flex-row md:items-center justify-between pointer-events-auto gap-4">
          <div className="flex items-center gap-3">
            <Waves className="text-amber-400" size={24} />
            <div>
              <h1 className="text-lg font-bold tracking-[0.2em] text-slate-100 uppercase">WAVE HORIZON</h1>
              <p className="text-[10px] font-mono text-slate-500 tracking-wider">GLOBAL OCEAN SWELL VISUALIZER</p>
            </div>
          </div>

          <div className="relative group">
            <div className="flex items-center gap-2 bg-slate-900/40 backdrop-blur-sm border border-slate-800 rounded-lg pl-3 pr-2 py-2 hover:border-slate-600 transition-colors">
              <MapPin size={14} className="text-slate-400" />
              <select 
                value={selectedLocation.id}
                onChange={(e) => {
                  const loc = LOCATIONS.find(l => l.id === e.target.value);
                  if (loc) setSelectedLocation(loc);
                }}
                className="bg-transparent text-xs font-mono text-slate-300 outline-none appearance-none cursor-pointer w-48 uppercase tracking-tight"
              >
                {LOCATIONS.map(loc => (
                  <option key={loc.id} value={loc.id} className="bg-slate-900 text-slate-300">
                    {loc.name}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="text-slate-500 pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Bottom Bar: Stats & Controls */}
        <div className="flex flex-col-reverse md:flex-row md:items-end justify-between gap-6 pointer-events-auto">
          
          {/* Controls */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-4">
               <button 
                onClick={() => setShowGrid(!showGrid)}
                className={`flex items-center gap-2 px-3 py-2 rounded-md transition-all border ${showGrid ? 'bg-slate-800/60 border-amber-900/30 text-amber-400' : 'bg-transparent border-transparent text-slate-500 hover:text-slate-300 hover:bg-slate-800/40'}`}
              >
                <Layers size={14} />
                <span className="text-[10px] font-bold tracking-wider uppercase">Grid System</span>
              </button>

              <div className="h-4 w-px bg-slate-800 hidden md:block"></div>

              <button 
                onClick={handleReplay}
                className="flex items-center gap-2 px-3 py-2 rounded-md transition-all bg-transparent border border-transparent text-slate-500 hover:text-slate-300 hover:bg-slate-800/40"
              >
                <RotateCcw size={14} />
                <span className="text-[10px] font-bold tracking-wider uppercase">Replay</span>
              </button>

              <div className="h-4 w-px bg-slate-800 hidden md:block"></div>

              <div className="text-[10px] text-slate-600 font-mono hidden md:block">
                {new Date().toLocaleDateString()}
              </div>
            </div>
            
            {/* Attribution */}
            <div className="px-3">
              <p className="text-[9px] text-slate-600 font-mono">Data Source: <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="hover:text-amber-500 transition-colors">Open-Meteo API</a></p>
            </div>
          </div>

          {/* Legend */}
          <div className="flex flex-wrap justify-end gap-x-6 gap-y-2">
            {[
              { label: 'Wave Height (m)', color: 'bg-amber-400' },
            ].map((item) => (
              <div key={item.label} className="flex items-center gap-2">
                <span className={`w-1.5 h-1.5 rounded-full ${item.color} shadow-[0_0_8px_currentColor] opacity-90`}></span>
                <span className="text-[10px] font-mono font-medium text-slate-400 uppercase tracking-wider">{item.label}</span>
              </div>
            ))}
          </div>

        </div>
      </div>
    </div>
  );
};

export default App;