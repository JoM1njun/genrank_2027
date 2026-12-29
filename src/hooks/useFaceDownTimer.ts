"use client";

/**
 * 엎어 두기 기울기 센서·시간 누적 훅
 *
 * 기준 문서: docs/spec-one-artifact.md (4~5절, 8절)
 * - iOS Safari: 사용자 시작 제스처 안에서 DeviceOrientationEvent.requestPermission() 호출
 * - beta/gamma 기준 2초 연속 엎음 판정 -> faceDownStartedAt 로컬 저장
 * - visibilitychange / pagehide 복귀 시 경과 시간 누적 (화면 꺼짐 구간 포함 시 includedScreenOff = true -> "약" 표기)
 * - 진동/알림음 절대 미사용
 * - 데스크톱·심사위원 체험용 스페이스바 및 버튼 폴백 제공
 */

import { useCallback, useEffect, useRef, useState } from "react";

export const FACE_DOWN_CONFIRM_MS = 2000;

export type SensorPermissionState = "idle" | "granted" | "denied" | "unsupported";

export type FaceDownPhase = "ready" | "pending_2s" | "face_down" | "revealed";

export interface FaceDownResult {
  totalMs: number;
  includedScreenOff: boolean;
  formattedDuration: string;
}

interface PersistedTimerState {
  accumulatedMs: number;
  faceDownStartedAt: number | null;
  hiddenAt: number | null;
  includedScreenOff: boolean;
}

interface UseFaceDownTimerOptions {
  /** 유물 ID별로 누적 감상 시간을 분리 저장한다 */
  artifactId: string | null;
  /** 엎어 두기 감지 활성 여부 (② 엎어 두기 화면 또는 1분 체험 모달이 열려 있을 때 true) */
  active: boolean;
  /** 뒤집기(또는 화면 꺼짐 후 복귀) 완료 시 호출 */
  onFlipUpComplete?: (result: FaceDownResult) => void;
}

interface DeviceOrientationEventWithPermission {
  requestPermission?: () => Promise<"granted" | "denied">;
}

interface WakeLockSentinelLike {
  release?: () => Promise<void>;
}

const STORAGE_PREFIX = "one-artifact:timer:v1:";

function getStorageKey(artifactId: string): string {
  return `${STORAGE_PREFIX}${artifactId}`;
}

function readPersistedState(artifactId: string | null): PersistedTimerState {
  if (!artifactId || typeof window === "undefined") {
    return {
      accumulatedMs: 0,
      faceDownStartedAt: null,
      hiddenAt: null,
      includedScreenOff: false,
    };
  }
  try {
    const raw = window.localStorage.getItem(getStorageKey(artifactId));
    if (!raw) {
      return {
        accumulatedMs: 0,
        faceDownStartedAt: null,
        hiddenAt: null,
        includedScreenOff: false,
      };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedTimerState>;
    return {
      accumulatedMs:
        typeof parsed.accumulatedMs === "number" && Number.isFinite(parsed.accumulatedMs)
          ? Math.max(0, parsed.accumulatedMs)
          : 0,
      faceDownStartedAt:
        typeof parsed.faceDownStartedAt === "number" && Number.isFinite(parsed.faceDownStartedAt)
          ? parsed.faceDownStartedAt
          : null,
      hiddenAt:
        typeof parsed.hiddenAt === "number" && Number.isFinite(parsed.hiddenAt)
          ? parsed.hiddenAt
          : null,
      includedScreenOff: parsed.includedScreenOff === true,
    };
  } catch {
    return {
      accumulatedMs: 0,
      faceDownStartedAt: null,
      hiddenAt: null,
      includedScreenOff: false,
    };
  }
}

function writePersistedState(artifactId: string | null, state: PersistedTimerState): void {
  if (!artifactId || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(getStorageKey(artifactId), JSON.stringify(state));
  } catch {
    // 스토리지 제한 환경에서는 메모리 상태로 계속 동작
  }
}

/**
 * 경과 밀리초를 "6분 12초" / "45초" 형식으로 포맷한다.
 * 화면 꺼짐 구간이 포함된 경우 기획서 규칙에 따라 앞에 "약 "을 붙인다.
 */
export function formatGazingDuration(totalMs: number, includedScreenOff: boolean): string {
  const safeSeconds = Math.max(0, Math.round(totalMs / 1000));
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;

  let core: string;
  if (minutes === 0) {
    core = `${seconds}초`;
  } else if (seconds === 0) {
    core = `${minutes}분`;
  } else {
    core = `${minutes}분 ${seconds}초`;
  }

  return includedScreenOff ? `약 ${core}` : core;
}

/**
 * W3C DeviceOrientationEvent (beta: [-180,180], gamma: [-90,90]) 기준 엎음 자세 판정
 * - 화면이 아래를 향할 때 |beta|는 180도에 가깝고 |gamma|는 0도에 가까움 (손에 엎어 들 때 기울기 여유 허용)
 */
export function isOrientationFaceDown(beta: number | null, gamma: number | null): boolean {
  if (beta === null || gamma === null) return false;
  if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return false;
  return Math.abs(beta) >= 140 && Math.abs(gamma) <= 55;
}

/**
 * 엎어 둔 상태에서 다시 화면을 보려고 뒤집었는지 판정 (히스테리시스 구간 적용)
 */
export function isOrientationFlippedUp(beta: number | null): boolean {
  if (beta === null || !Number.isFinite(beta)) return false;
  return Math.abs(beta) <= 105;
}

export function useFaceDownTimer(options: UseFaceDownTimerOptions) {
  const { artifactId, active, onFlipUpComplete } = options;

  const [permission, setPermission] = useState<SensorPermissionState>("idle");
  const [phase, setPhase] = useState<FaceDownPhase>("ready");
  const [accumulatedMs, setAccumulatedMs] = useState<number>(0);
  const [faceDownStartedAt, setFaceDownStartedAt] = useState<number | null>(null);
  const [includedScreenOff, setIncludedScreenOff] = useState<boolean>(false);
  const [sensorAvailable, setSensorAvailable] = useState<boolean>(false);
  const [confirmProgressMs, setConfirmProgressMs] = useState<number>(0);

  const onFlipUpRef = useRef(onFlipUpComplete);
  onFlipUpRef.current = onFlipUpComplete;

  const stateRef = useRef<PersistedTimerState>({
    accumulatedMs: 0,
    faceDownStartedAt: null,
    hiddenAt: null,
    includedScreenOff: false,
  });

  const pendingSinceRef = useRef<number | null>(null);
  const confirmTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const manualFaceDownRef = useRef<boolean>(false);

  const syncPersist = useCallback(
    (next: PersistedTimerState) => {
      stateRef.current = next;
      setAccumulatedMs(next.accumulatedMs);
      setFaceDownStartedAt(next.faceDownStartedAt);
      setIncludedScreenOff(next.includedScreenOff);
      writePersistedState(artifactId, next);
    },
    [artifactId]
  );

  const clearConfirmTimer = useCallback(() => {
    if (confirmTimerRef.current !== null) {
      clearInterval(confirmTimerRef.current);
      confirmTimerRef.current = null;
    }
    pendingSinceRef.current = null;
    setConfirmProgressMs(0);
  }, []);

  const releaseWakeLock = useCallback(() => {
    const sentinel = wakeLockRef.current;
    wakeLockRef.current = null;
    if (sentinel?.release) {
      void sentinel.release().catch(() => undefined);
    }
  }, []);

  const requestWakeLock = useCallback(() => {
    if (typeof navigator === "undefined") return;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
    };
    if (!nav.wakeLock?.request) return;
    void nav.wakeLock
      .request("screen")
      .then((sentinel) => {
        wakeLockRef.current = sentinel;
      })
      .catch(() => undefined);
  }, []);

  /**
   * 엎음 확정 (faceDownStartedAt 로컬 저장)
   */
  const commitFaceDownStart = useCallback(
    (startedAtMs: number) => {
      clearConfirmTimer();
      const prev = stateRef.current;
      const next: PersistedTimerState = {
        accumulatedMs: prev.accumulatedMs,
        faceDownStartedAt: startedAtMs,
        hiddenAt: null,
        includedScreenOff: prev.includedScreenOff,
      };
      syncPersist(next);
      setPhase("face_down");
      requestWakeLock();
    },
    [clearConfirmTimer, requestWakeLock, syncPersist]
  );

  /**
   * 뒤집기 완료 (누적 시간 합산 후 onFlipUpComplete 콜백 호출)
   */
  const finishFaceDownSession = useCallback(
    (markScreenOff: boolean) => {
      clearConfirmTimer();
      releaseWakeLock();
      manualFaceDownRef.current = false;

      const prev = stateRef.current;
      const now = Date.now();
      const elapsed =
        prev.faceDownStartedAt !== null ? Math.max(0, now - prev.faceDownStartedAt) : 0;
      const nextTotal = prev.accumulatedMs + elapsed;
      const nextScreenOff = prev.includedScreenOff || markScreenOff;

      const next: PersistedTimerState = {
        accumulatedMs: nextTotal,
        faceDownStartedAt: null,
        hiddenAt: null,
        includedScreenOff: nextScreenOff,
      };
      syncPersist(next);
      setPhase("revealed");

      onFlipUpRef.current?.({
        totalMs: nextTotal,
        includedScreenOff: nextScreenOff,
        formattedDuration: formatGazingDuration(nextTotal, nextScreenOff),
      });
    },
    [clearConfirmTimer, releaseWakeLock, syncPersist]
  );

  /**
   * iOS Safari 센서 권한 요청 — 반드시 시작 버튼 클릭 제스처 안에서 호출
   */
  const requestSensorPermission = useCallback(async (): Promise<SensorPermissionState> => {
    if (typeof window === "undefined" || typeof window.DeviceOrientationEvent === "undefined") {
      setPermission("unsupported");
      return "unsupported";
    }
    const orientationCtor = window.DeviceOrientationEvent as unknown as DeviceOrientationEventWithPermission;
    if (typeof orientationCtor.requestPermission === "function") {
      try {
        const res = await orientationCtor.requestPermission();
        const mapped: SensorPermissionState = res === "granted" ? "granted" : "denied";
        setPermission(mapped);
        return mapped;
      } catch {
        setPermission("denied");
        return "denied";
      }
    }
    setPermission("granted");
    return "granted";
  }, []);

  /**
   * 데스크톱·심사위원 체험용 수동 엎기 / 뒤집기 토글 (스페이스바·버튼 공용)
   */
  const toggleManualFaceDown = useCallback(() => {
    if (!active) return;
    if (stateRef.current.faceDownStartedAt !== null) {
      finishFaceDownSession(false);
    } else {
      manualFaceDownRef.current = true;
      commitFaceDownStart(Date.now());
    }
  }, [active, commitFaceDownStart, finishFaceDownSession]);

  /**
   * 다시 엎어서 이어서 보기 (기존 누적 시간 유지)
   */
  const prepareResume = useCallback(() => {
    clearConfirmTimer();
    manualFaceDownRef.current = false;
    setPhase("ready");
  }, [clearConfirmTimer]);

  /**
   * 다른 유물로 전환 시 타이머 상태 초기화
   */
  const resetForArtifact = useCallback(
    (clearStorage = false) => {
      clearConfirmTimer();
      releaseWakeLock();
      manualFaceDownRef.current = false;
      const fresh: PersistedTimerState = {
        accumulatedMs: 0,
        faceDownStartedAt: null,
        hiddenAt: null,
        includedScreenOff: false,
      };
      stateRef.current = fresh;
      setAccumulatedMs(0);
      setFaceDownStartedAt(null);
      setIncludedScreenOff(false);
      setPhase("ready");
      if (clearStorage && artifactId && typeof window !== "undefined") {
        try {
          window.localStorage.removeItem(getStorageKey(artifactId));
        } catch {
          // ignore
        }
      }
    },
    [artifactId, clearConfirmTimer, releaseWakeLock]
  );

  // 유물 ID 변경 시 로컬 저장된 누적 시간/진행 중 세션 복원
  useEffect(() => {
    clearConfirmTimer();
    const persisted = readPersistedState(artifactId);
    stateRef.current = persisted;
    setAccumulatedMs(persisted.accumulatedMs);
    setFaceDownStartedAt(persisted.faceDownStartedAt);
    setIncludedScreenOff(persisted.includedScreenOff);

    // 화면이 꺼졌다가 다시 열린 세션이 남아 있다면 즉시 "약" 표기로 정산
    if (persisted.faceDownStartedAt !== null && persisted.hiddenAt !== null && active) {
      finishFaceDownSession(true);
    } else if (persisted.faceDownStartedAt !== null) {
      setPhase("face_down");
    } else {
      setPhase("ready");
    }
  }, [artifactId, active, clearConfirmTimer, finishFaceDownSession]);

  // DeviceOrientationEvent 리스너 (2초 연속 엎음 판정 및 뒤집기 감지)
  useEffect(() => {
    if (!active || typeof window === "undefined") {
      clearConfirmTimer();
      releaseWakeLock();
      return;
    }

    const handleOrientation = (event: DeviceOrientationEvent) => {
      if (event.beta === null && event.gamma === null) return;
      setSensorAvailable(true);

      // 수동(스페이스바/버튼)으로 엎은 상태는 센서 지터로 해제하지 않음
      if (manualFaceDownRef.current) return;

      const currentlyFaceDown = stateRef.current.faceDownStartedAt !== null;

      if (!currentlyFaceDown) {
        if (isOrientationFaceDown(event.beta, event.gamma)) {
          if (pendingSinceRef.current === null) {
            const startedPending = Date.now();
            pendingSinceRef.current = startedPending;
            setPhase("pending_2s");
            setConfirmProgressMs(0);

            confirmTimerRef.current = setInterval(() => {
              const since = pendingSinceRef.current;
              if (since === null) return;
              const heldMs = Date.now() - since;
              setConfirmProgressMs(Math.min(FACE_DOWN_CONFIRM_MS, heldMs));
              if (heldMs >= FACE_DOWN_CONFIRM_MS) {
                commitFaceDownStart(since);
              }
            }, 100);
          }
        } else if (pendingSinceRef.current !== null) {
          clearConfirmTimer();
          setPhase("ready");
        }
      } else if (isOrientationFlippedUp(event.beta)) {
        finishFaceDownSession(false);
      }
    };

    window.addEventListener("deviceorientation", handleOrientation);
    return () => {
      window.removeEventListener("deviceorientation", handleOrientation);
      clearConfirmTimer();
      releaseWakeLock();
    };
  }, [active, clearConfirmTimer, commitFaceDownStart, finishFaceDownSession, releaseWakeLock]);

  // visibilitychange / pagehide: 화면 꺼짐 기록 및 복귀 시 경과 시간 누적("약" 표기)
  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") return;

    const markHidden = () => {
      const curr = stateRef.current;
      if (curr.faceDownStartedAt !== null) {
        const next: PersistedTimerState = {
          ...curr,
          hiddenAt: Date.now(),
          includedScreenOff: true,
        };
        syncPersist(next);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        markHidden();
      } else if (document.visibilityState === "visible") {
        const curr = readPersistedState(artifactId);
        stateRef.current = curr;
        if (curr.faceDownStartedAt !== null && curr.hiddenAt !== null) {
          finishFaceDownSession(true);
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", markHidden);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", markHidden);
    };
  }, [artifactId, finishFaceDownSession, syncPersist]);

  // 데스크톱·심사위원 체험용 스페이스바 폴백
  useEffect(() => {
    if (!active || typeof window === "undefined") return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
        return;
      }
      event.preventDefault();
      toggleManualFaceDown();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [active, toggleManualFaceDown]);

  return {
    phase,
    permission,
    sensorAvailable,
    accumulatedMs,
    faceDownStartedAt,
    includedScreenOff,
    confirmProgressMs,
    formattedDuration: formatGazingDuration(accumulatedMs, includedScreenOff),
    requestSensorPermission,
    toggleManualFaceDown,
    prepareResume,
    resetForArtifact,
  };
}
