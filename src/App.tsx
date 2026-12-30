import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RadioAudio } from './audio/RadioAudio';
import { parseVoiceCommand, VoicePTTController } from './audio/VoicePTT';
import { CockpitCanopySurround } from './components/CockpitCanopySurround';
import { DebriefScreen } from './components/DebriefScreen';
import { FlightControls } from './components/FlightControls';
import { HarvardPanel } from './components/HarvardPanel';
import { PreFlightScreen } from './components/PreFlightScreen';
import { TopBar } from './components/TopBar';
import { VfrMapSheet } from './components/VfrMapSheet';
import { Windscreen3D } from './components/Windscreen3D';
import { WorkflowStrip } from './components/WorkflowStrip';
import { getRouteById, pickRandomRoute } from './engine/routes';
import { SimEngine } from './engine/SimEngine';
import type {
  AltitudeMode,
  DifficultyMode,
  FiveTSubItems,
  FocusZone,
  InputMode,
  NextLegSubItems,
  SimSnapshot,
  TimeCompression,
} from './engine/types';

export default function App() {
  const audioRef = useRef<RadioAudio | null>(null);
  if (!audioRef.current) {
    audioRef.current = new RadioAudio();
  }

  const engine = useMemo(() => new SimEngine(), []);
  const [snap, setSnap] = useState<SimSnapshot>(() => engine.getSnapshot());
  const [selectedRouteId, setSelectedRouteId] = useState<string>('random');
  const [lookYawDeg, setLookYawDeg] = useState(0);
  const [lookPitchDeg, setLookPitchDeg] = useState(0);
  const lookRef = useRef({ yaw: 0, pitch: 0 });
  const lastScanAwardMsRef = useRef(0);
  const voiceRef = useRef<VoicePTTController | null>(null);
  const heldKeysRef = useRef<Set<string>>(new Set());

  const handleRecenterLook = useCallback(() => {
    lookRef.current = { yaw: 0, pitch: 0 };
    setLookYawDeg(0);
    setLookPitchDeg(0);
    if (engine.getSnapshot().focusZone !== 'map') {
      engine.setFocusZone('outside');
    }
  }, [engine]);

  const handleFreeLookDelta = useCallback(
    (dYaw: number, dPitch: number) => {
      const nextYaw = Math.max(-85, Math.min(85, lookRef.current.yaw + dYaw));
      const nextPitch = Math.max(-28, Math.min(20, lookRef.current.pitch + dPitch));
      lookRef.current = { yaw: nextYaw, pitch: nextPitch };
      setLookYawDeg(nextYaw);
      setLookPitchDeg(nextPitch);

      const curZone = engine.getSnapshot().focusZone;
      if (curZone !== 'map') {
        if (nextPitch <= -14 && Math.abs(nextYaw) < 28) {
          if (curZone === 'outside') engine.setFocusZone('flight');
        } else if (nextPitch > -10 || Math.abs(nextYaw) >= 28) {
          if (curZone !== 'outside') engine.setFocusZone('outside');
        }
      }

      if (Math.abs(nextYaw) >= 30) {
        const now = Date.now();
        if (now - lastScanAwardMsRef.current > 2000) {
          lastScanAwardMsRef.current = now;
          engine.registerLookoutScan();
        }
      }
    },
    [engine],
  );

  const dispatchVoiceActions = useCallback(
    (transcript: string) => {
      const actions = parseVoiceCommand(transcript);
      for (const act of actions) {
        switch (act.type) {
          case 'hack':
            engine.triggerHack();
            break;
          case 'haa':
            engine.triggerHaaCheck();
            break;
          case 'fiveTAll':
            engine.completeFiveTAll();
            break;
          case 'fiveTItem':
            if (act.value) engine.advanceFiveT(act.value as keyof FiveTSubItems);
            break;
          case 'haal':
            engine.acknowledgeHaalScan();
            break;
          case 'gsVisual':
            engine.completeGsCheck('visual');
            break;
          case 'gsRevise':
            engine.completeGsCheck('reviseEta');
            break;
          case 'gsFallback':
            engine.completeGsCheck('fallbackTiming');
            break;
          case 'opsFull':
            engine.completeOpsCheck('full');
            break;
          case 'opsCompressFuel':
            engine.completeOpsCheck('compressFuel');
            break;
          case 'tpAll':
            engine.completeTpBriefAll();
            break;
          case 'tpFallback':
            engine.advanceTpBrief('fallbackBigMed');
            break;
          case 'tpItem':
            if (act.value) engine.advanceTpBrief(act.value as 'big' | 'medium' | 'small');
            break;
          case 'nextLeg':
            engine.advanceNextLegPrep();
            break;
          case 'radioIgnore':
            engine.respondRadio('ignored');
            break;
          case 'radioConflict':
            engine.respondRadio('conflict');
            break;
          case 'radioPosition':
            engine.respondRadio('position');
            break;
          case 'hazardAck':
            engine.acknowledgeHazard();
            break;
          case 'openKneeboard':
            engine.setFocusZone('map');
            break;
          case 'openSystems':
            engine.setFocusZone('systems');
            break;
          case 'eyesUp':
            engine.setFocusZone('outside');
            break;
        }
      }
    },
    [engine],
  );

  // Wire engine callbacks & subscription
  useEffect(() => {
    const audio = audioRef.current!;
    engine.setCallbacks({
      onRadioCall: (call) => {
        audio.playRadioCall(call.message, call.isFactor);
      },
      onAlertTone: (kind) => {
        audio.playAlertTone(kind);
      },
    });
    const unsub = engine.subscribe(setSnap);
    return () => {
      unsub();
      engine.stopLoop();
      audio.stopSpeech();
    };
  }, [engine]);

  // Wire Voice PTT controller
  useEffect(() => {
    voiceRef.current = new VoicePTTController(
      (text, isFinal) => {
        engine.setVoiceState(true, text);
        if (isFinal) {
          dispatchVoiceActions(text);
        }
      },
      (listening) => {
        engine.setVoiceState(listening);
      },
    );
    return () => {
      voiceRef.current?.stop();
    };
  }, [engine, dispatchVoiceActions]);

  const voiceSupported = useMemo(
    () =>
      typeof window !== 'undefined' &&
      Boolean(
        (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
          .SpeechRecognition ||
          (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
            .webkitSpeechRecognition,
      ),
    [],
  );

  // Global smooth stick/throttle keys + gaze focus hotkeys
  useEffect(() => {
    if (snap.phase !== 'flying') {
      heldKeysRef.current.clear();
      return;
    }

    const syncStickFromKeys = () => {
      const k = heldKeysRef.current;
      let sx = 0;
      let sy = 0;
      if (k.has('a') || k.has('arrowleft')) sx -= 1;
      if (k.has('d') || k.has('arrowright')) sx += 1;
      if (k.has('w') || k.has('arrowup')) sy -= 1;
      if (k.has('s') || k.has('arrowdown')) sy += 1;
      engine.setStickInput(sx, sy);
    };

    const toggleZone = (target: FocusZone) => {
      const cur = engine.getSnapshot().focusZone;
      engine.setFocusZone(cur === target ? 'outside' : target);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      const key = e.key.toLowerCase();

      // Hold Space for Voice PTT
      if (e.code === 'Space' && snap.inputMode === 'voice') {
        e.preventDefault();
        if (!e.repeat) voiceRef.current?.start();
        return;
      }

      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
        e.preventDefault();
        heldKeysRef.current.add(key);
        syncStickFromKeys();
        return;
      }

      if (key === 'q') {
        e.preventDefault();
        engine.adjustThrottle(-5);
      } else if (key === 'e') {
        e.preventDefault();
        engine.adjustThrottle(5);
      } else if (key === 'f') {
        toggleZone('flight');
      } else if (key === 'c') {
        toggleZone('comms');
      } else if (key === 'y') {
        toggleZone('systems');
      } else if (key === 'm' || key === 'k') {
        toggleZone('map');
      } else if (key === 'r') {
        handleRecenterLook();
      } else if (key === 'escape') {
        handleRecenterLook();
      } else if (key === '1') {
        engine.triggerHack();
      } else if (key === '2') {
        engine.triggerHaaCheck();
      } else if (key === '3') {
        engine.advanceFiveT();
      } else if (key === '4') {
        engine.acknowledgeHaalScan();
      } else if (key === '5') {
        const s = engine.getSnapshot();
        const denial = s.visualDenial?.active && s.visualDenial.target === 'gsCheck';
        engine.completeGsCheck(denial ? 'fallbackTiming' : 'visual');
      } else if (key === '6') {
        toggleZone('systems');
      } else if (key === '7') {
        const s = engine.getSnapshot();
        const denial = s.visualDenial?.active && s.visualDenial.target === 'tpSmall';
        engine.advanceTpBrief(denial ? 'fallbackBigMed' : undefined);
      } else if (key === '8') {
        engine.advanceNextLegPrep();
      } else if (key === 'p') {
        engine.togglePause();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (e.code === 'Space' && snap.inputMode === 'voice') {
        e.preventDefault();
        voiceRef.current?.stop();
        return;
      }
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
        heldKeysRef.current.delete(key);
        syncStickFromKeys();
      }
    };

    const onBlur = () => {
      heldKeysRef.current.clear();
      engine.setStickInput(0, 0);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [engine, snap.phase, snap.inputMode, handleRecenterLook]);

  const handleLaunch = (overrideDiff?: DifficultyMode) => {
    audioRef.current?.unlock();
    lookRef.current = { yaw: 0, pitch: 0 };
    setLookYawDeg(0);
    setLookPitchDeg(0);
    const route = selectedRouteId === 'random' ? pickRandomRoute() : getRouteById(selectedRouteId);
    engine.startSortie({
      difficulty: overrideDiff ?? snap.difficulty,
      timeCompression: snap.timeCompression,
      route,
    });
  };

  const handleRetrySame = () => {
    audioRef.current?.unlock();
    lookRef.current = { yaw: 0, pitch: 0 };
    setLookYawDeg(0);
    setLookPitchDeg(0);
    engine.startSortie({
      difficulty: snap.difficulty,
      timeCompression: snap.timeCompression,
      route: snap.route,
    });
  };

  const handleEscalate = (nextDiff: DifficultyMode) => {
    audioRef.current?.unlock();
    lookRef.current = { yaw: 0, pitch: 0 };
    setLookYawDeg(0);
    setLookPitchDeg(0);
    engine.startSortie({
      difficulty: nextDiff,
      timeCompression: snap.timeCompression,
      route: pickRandomRoute(),
    });
  };

  if (snap.phase === 'preflight') {
    return (
      <PreFlightScreen
        difficulty={snap.difficulty}
        timeCompression={snap.timeCompression}
        inputMode={snap.inputMode}
        altitudeMode={snap.altitudeMode}
        selectedRouteId={selectedRouteId}
        voiceSupported={voiceSupported}
        onSelectDifficulty={(d) => engine.configurePreFlight({ difficulty: d })}
        onSelectTimeCompression={(tc: TimeCompression) =>
          engine.configurePreFlight({ timeCompression: tc })
        }
        onSelectInputMode={(m: InputMode) => engine.configurePreFlight({ inputMode: m })}
        onSelectAltitudeMode={(a: AltitudeMode) =>
          engine.configurePreFlight({ altitudeMode: a })
        }
        onSelectRoute={(id) => {
          setSelectedRouteId(id);
          if (id !== 'random') {
            engine.configurePreFlight({ route: getRouteById(id) });
          }
        }}
        onLaunch={() => handleLaunch()}
      />
    );
  }

  if (snap.phase === 'debrief' && snap.debrief) {
    return (
      <DebriefScreen
        report={snap.debrief}
        onRetry={handleRetrySame}
        onEscalate={handleEscalate}
        onReturnBriefing={() => engine.returnToPreFlight()}
      />
    );
  }

  // CT-156 Harvard II Cockpit Layout (100dvh safe for desktop & mobile)
  return (
    <div className="h-[100dvh] w-screen overflow-hidden flex flex-col bg-[#0B0E11] relative">
      <TopBar
        routeName={snap.route.name}
        callsign={snap.route.callsign}
        legNumber={snap.legNumber}
        difficulty={snap.difficulty}
        timeCompression={snap.timeCompression}
        inputMode={snap.inputMode}
        altitudeMode={snap.altitudeMode}
        muted={snap.muted}
        paused={snap.paused}
        voiceListening={snap.voiceListening}
        focusZone={snap.focusZone}
        headsDownDurationSec={snap.headsDownDurationSec}
        onReturnOutside={() => engine.setFocusZone('outside')}
        onToggleTimeCompression={() =>
          engine.setTimeCompression(snap.timeCompression === 1 ? 1.5 : 1)
        }
        onToggleInputMode={() =>
          engine.setInputMode(snap.inputMode === 'silent' ? 'voice' : 'silent')
        }
        onToggleAltitudeMode={() =>
          engine.setAltitudeMode(snap.altitudeMode === 'visual' ? 'radalt' : 'visual')
        }
        onToggleMute={() => {
          const next = !snap.muted;
          audioRef.current?.setMuted(next);
          engine.setMuted(next);
        }}
        onTogglePause={() => engine.togglePause()}
        onEndDebrief={() => engine.abortToDebrief()}
      />

      {/* Full-viewport CT-156 Harvard II Cockpit Stage */}
      <div className="flex-1 min-h-0 relative overflow-hidden">
        {/* Layer 1: Full-viewport 6-DOF WebGL Satellite 3D Windscreen with free-look & outside blur */}
        <Windscreen3D
          engine={engine}
          snapshot={snap}
          lookYawDeg={lookYawDeg}
          lookPitchDeg={lookPitchDeg}
          onFreeLookDelta={handleFreeLookDelta}
          onRecenterLook={handleRecenterLook}
          onAcknowledgeHazard={(id) => engine.acknowledgeHazard(id)}
          onReturnOutside={() => engine.setFocusZone('outside')}
        />

        {/* Layer 1b: Full-Surround Circular Grey CT-156 Canopy Bow, Mirrors & Side Tub Walls */}
        <CockpitCanopySurround lookYawDeg={lookYawDeg} lookPitchDeg={lookPitchDeg} />

        {/* Layer 2: Centered Tapered Harvard II Instrument Panel (flanked by open prairie on md+) */}
        <HarvardPanel
          snapshot={snap}
          lookYawDeg={lookYawDeg}
          lookPitchDeg={lookPitchDeg}
          onFocusZone={(zone) => engine.setFocusZone(zone)}
          onTriggerHack={() => engine.triggerHack()}
          onTriggerHaa={() => engine.triggerHaaCheck()}
          onCompleteGs={(mode) => engine.completeGsCheck(mode)}
          onCheckGauge={(k) => engine.checkSystemsGauge(k)}
          onCompleteOps={(mode) => engine.completeOpsCheck(mode)}
          onRespondRadio={(action) => engine.respondRadio(action)}
        />

        {/* Minimal Single-Pill Sequential Workflow Guide (Gates 1 → 8) */}
        <WorkflowStrip
          snapshot={snap}
          onTriggerHack={() => engine.triggerHack()}
          onTriggerHaa={() => engine.triggerHaaCheck()}
          onAdvanceFiveT={() => engine.advanceFiveT()}
          onCompleteGs={(mode) => engine.completeGsCheck(mode)}
          onCompleteOpsCompress={() => engine.completeOpsCheck('compressFuel')}
          onOpenSystems={() => engine.setFocusZone('systems')}
          onOpenMap={() => engine.setFocusZone('map')}
          onAdvanceTp={(fallback) =>
            engine.advanceTpBrief(fallback ? 'fallbackBigMed' : undefined)
          }
          onAdvanceNextLeg={() => engine.advanceNextLegPrep()}
          onRespondRadio={(action) => engine.respondRadio(action)}
        />

        {/* Layer 3: Flanking Throttle & Virtual Stick Controls */}
        <FlightControls
          snapshot={snap}
          onStickChange={(x, y) => engine.setStickInput(x, y)}
          onThrottleChange={(pct) => engine.setThrottlePct(pct)}
          onOpenMap={() =>
            engine.setFocusZone(snap.focusZone === 'map' ? 'outside' : 'map')
          }
          onPttStart={() => voiceRef.current?.start()}
          onPttStop={() => voiceRef.current?.stop()}
        />

        {/* Layer 4: Compact Held-Up VFR Map & Paper Flow Card */}
        <VfrMapSheet
          snapshot={snap}
          onClose={() => engine.setFocusZone('outside')}
          onAdvanceFiveT={(item) => engine.advanceFiveT(item)}
          onAdvanceTp={(item) => engine.advanceTpBrief(item)}
          onAdvanceNextLeg={(item: keyof NextLegSubItems | undefined) =>
            engine.advanceNextLegPrep(item)
          }
        />
      </div>
    </div>
  );
}
