import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RadioAudio } from './audio/RadioAudio';
import { parseVoiceCommand, VoicePTTController } from './audio/VoicePTT';
import { DebriefScreen } from './components/DebriefScreen';
import { FlightControls } from './components/FlightControls';
import { PreFlightScreen } from './components/PreFlightScreen';
import { TopBar } from './components/TopBar';
import { Windscreen3D } from './components/Windscreen3D';
import { WorkflowStrip } from './components/WorkflowStrip';
import {
  getDefaultCockpitDetail,
  isMobileDevice,
  type CockpitDetail,
  type Ct156PickResult,
  type SharedCameraFrame,
} from './cockpit3d/cockpitFov';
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

const Cockpit3D = lazy(() => import('./components/Cockpit3D'));
const VfrMapSheet = lazy(() => import('./components/VfrMapSheet'));

export default function App() {
  const audioRef = useRef<RadioAudio | null>(null);
  if (!audioRef.current) {
    audioRef.current = new RadioAudio();
  }

  const engine = useMemo(() => new SimEngine(), []);
  const [snap, setSnap] = useState<SimSnapshot>(() => engine.getSnapshot());
  const [selectedRouteId, setSelectedRouteId] = useState<string>('random');
  const [cockpitDetail, setCockpitDetail] = useState<CockpitDetail>(() => getDefaultCockpitDetail());
  const [lookYawDeg, setLookYawDeg] = useState(0);
  const [lookPitchDeg, setLookPitchDeg] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const lookRef = useRef({ yaw: 0, pitch: 0 });
  const cockpitRenderRef = useRef<((frame: SharedCameraFrame) => void) | null>(null);
  const cockpitPickRef = useRef<((clientX: number, clientY: number) => Ct156PickResult) | null>(null);
  const lastScanAwardMsRef = useRef(0);
  const voiceRef = useRef<VoicePTTController | null>(null);
  const heldKeysRef = useRef<Set<string>>(new Set());

  const setHeadLook = useCallback((yaw: number, pitch: number) => {
    const clampedYaw = Math.max(-160, Math.min(160, yaw));
    const clampedPitch = Math.max(-75, Math.min(75, pitch));
    lookRef.current = { yaw: clampedYaw, pitch: clampedPitch };
    setLookYawDeg(clampedYaw);
    setLookPitchDeg(clampedPitch);
  }, []);

  const handleRecenterLook = useCallback(() => {
    setHeadLook(0, 0);
    setZoomed(false);
    engine.setFocusZone('outside');
  }, [engine, setHeadLook]);

  const lookAtPanel = useCallback(
    (zone: 'flight' | 'systems' | 'comms') => {
      const targetYaw = zone === 'systems' ? 10 : zone === 'comms' ? 4 : 0;
      const targetPitch = isMobileDevice() ? -20 : -24;
      setHeadLook(targetYaw, targetPitch);
      engine.setFocusZone(zone);
    },
    [engine, setHeadLook],
  );

  const handleFreeLookDelta = useCallback(
    (dYaw: number, dPitch: number) => {
      const nextYaw = Math.max(-160, Math.min(160, lookRef.current.yaw + dYaw));
      const nextPitch = Math.max(-75, Math.min(75, lookRef.current.pitch + dPitch));
      lookRef.current = { yaw: nextYaw, pitch: nextPitch };
      setLookYawDeg(nextYaw);
      setLookPitchDeg(nextPitch);

      const curZone = engine.getSnapshot().focusZone;
      if (curZone !== 'map') {
        if (nextPitch <= -14 && Math.abs(nextYaw) < 42) {
          const wantZone: FocusZone = nextYaw >= 10 ? 'systems' : 'flight';
          if (curZone === 'outside') engine.setFocusZone(wantZone);
        } else if (nextPitch > -10 || Math.abs(nextYaw) >= 45) {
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

  const handleCameraFrame = useCallback((frame: SharedCameraFrame) => {
    cockpitRenderRef.current?.(frame);
  }, []);

  const handleSceneClick = useCallback(
    (clientX: number, clientY: number): boolean => {
      const pick = cockpitPickRef.current?.(clientX, clientY);
      if (!pick || !pick.hitPanel) return false;

      const cur = engine.getSnapshot();
      const key = pick.screenKey?.toLowerCase() ?? null;

      // If looking outside, clicking any part of the 3D panel tilts down to inspect it crisply
      if (cur.focusZone === 'outside') {
        const isEng = key === 'trq' || key === 'itt' || key === 'np' || key === 'annun';
        lookAtPanel(isEng ? 'systems' : key === 'rmu' ? 'comms' : 'flight');
        return true;
      }

      if (cur.focusZone === 'map') return false;

      // Already looking at panel: clicking specific 3D instrument triggers its workflow action
      if (key === 'clock') {
        engine.triggerHack();
        return true;
      }
      if (key === 'eadi' || key === 'ehsi' || key === 'asi' || key === 'alt' || key === 'vsi' || key === 'stby') {
        engine.triggerHaaCheck();
        engine.acknowledgeHaalScan();
        return true;
      }
      if (key === 'trq') {
        engine.checkSystemsGauge('fuel');
        return true;
      }
      if (key === 'itt') {
        engine.checkSystemsGauge('engineTemp');
        return true;
      }
      if (key === 'np') {
        if (!cur.systems.hydraulics.checked) engine.checkSystemsGauge('hydraulics');
        else engine.checkSystemsGauge('oilPressure');
        return true;
      }
      if (key === 'annun') {
        const order = ['fuel', 'hydraulics', 'engineTemp', 'oilPressure'] as const;
        const next = order.find((k) => !cur.systems[k].checked);
        if (next) engine.checkSystemsGauge(next);
        return true;
      }
      if (key === 'gps') {
        const denial = cur.visualDenial?.active && cur.visualDenial.target === 'gsCheck';
        engine.completeGsCheck(denial ? 'fallbackTiming' : 'visual');
        return true;
      }
      if (key === 'rmu') {
        engine.setFocusZone(cur.focusZone === 'comms' ? 'flight' : 'comms');
        return true;
      }
      return true;
    },
    [engine, lookAtPanel],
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
      if (cur === target) {
        handleRecenterLook();
      } else if (target === 'flight' || target === 'systems' || target === 'comms') {
        lookAtPanel(target);
      } else {
        engine.setFocusZone(target);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if (e.key === 'Shift') {
        setZoomed(true);
        return;
      }

      const key = e.key.toLowerCase();

      // During 10s pre-route Quick Map Study: Enter/Escape/Space skips straight to flying, block flight controls
      if (engine.getSnapshot().mapStudyRemainingSec > 0) {
        if (
          e.key === 'Escape' ||
          e.key === 'Enter' ||
          (e.code === 'Space' && snap.inputMode !== 'voice')
        ) {
          e.preventDefault();
          engine.skipMapStudy();
        }
        return;
      }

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
        engine.adjustThrottle(-1.1);
      } else if (key === 'e') {
        e.preventDefault();
        engine.adjustThrottle(1.1);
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
      if (e.key === 'Shift') {
        setZoomed(false);
        return;
      }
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
      setZoomed(false);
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
  }, [engine, snap.phase, snap.inputMode, handleRecenterLook, lookAtPanel]);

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
      startMapStudy: true,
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
      startMapStudy: true,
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
      startMapStudy: true,
    });
  };

  if (snap.phase === 'preflight') {
    return (
      <PreFlightScreen
        difficulty={snap.difficulty}
        timeCompression={snap.timeCompression}
        inputMode={snap.inputMode}
        altitudeMode={snap.altitudeMode}
        cockpitDetail={cockpitDetail}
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
        onSelectCockpitDetail={setCockpitDetail}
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
          zoomed={zoomed}
          onToggleZoom={() => setZoomed((z) => !z)}
          onFreeLookDelta={handleFreeLookDelta}
          onRecenterLook={handleRecenterLook}
          onLookDownPanel={() => lookAtPanel('flight')}
          onCameraFrame={handleCameraFrame}
          onSceneClick={handleSceneClick}
          onAcknowledgeHazard={(id) => engine.acknowledgeHazard(id)}
          onReturnOutside={handleRecenterLook}
        />

        {/* Layer 2: True 3D Three.js CT-156 Harvard II Cockpit & Airframe (lazy-loaded) */}
        <Suspense fallback={null}>
          <Cockpit3D
            snapshot={snap}
            cockpitDetail={cockpitDetail}
            zoomed={zoomed}
            onToggleZoom={() => setZoomed((z) => !z)}
            onThrottleChange={(pct) => engine.setThrottlePct(pct)}
            renderCallbackRef={cockpitRenderRef}
            pickCallbackRef={cockpitPickRef}
            onReturnOutside={handleRecenterLook}
            onTriggerHack={() => engine.triggerHack()}
            onCompleteGs={(mode) => engine.completeGsCheck(mode)}
            onCheckGauge={(k) => engine.checkSystemsGauge(k)}
            onCompleteOps={(mode) => engine.completeOpsCheck(mode)}
            onRespondRadio={(action) => engine.respondRadio(action)}
          />
        </Suspense>

        {/* Minimal Single-Pill Sequential Workflow Guide (Gates 1 → 8) */}
        <WorkflowStrip
          snapshot={snap}
          onTriggerHack={() => engine.triggerHack()}
          onTriggerHaa={() => engine.triggerHaaCheck()}
          onAdvanceFiveT={() => engine.advanceFiveT()}
          onCompleteGs={(mode) => engine.completeGsCheck(mode)}
          onCompleteOpsCompress={() => engine.completeOpsCheck('compressFuel')}
          onOpenSystems={() => lookAtPanel('systems')}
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

        {/* Layer 4: Compact Held-Up VFR Map & Paper Flow Card (lazy-loaded on first open) */}
        {snap.focusZone === 'map' && (
          <Suspense fallback={null}>
            <VfrMapSheet
              snapshot={snap}
              onClose={handleRecenterLook}
              onSkipMapStudy={() => engine.skipMapStudy()}
              onAdvanceFiveT={(item) => engine.advanceFiveT(item)}
              onAdvanceTp={(item) => engine.advanceTpBrief(item)}
              onAdvanceNextLeg={(item: keyof NextLegSubItems | undefined) =>
                engine.advanceNextLegPrep(item)
              }
            />
          </Suspense>
        )}
      </div>
    </div>
  );
}
