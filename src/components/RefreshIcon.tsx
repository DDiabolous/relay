import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, Check } from 'lucide-react';

interface RefreshIconProps {
  spinning: boolean;
  className?: string;
}

/**
 * 物理缓动刷新图标：
 * - 点击/触发后以 ease-out 顺滑推进至少一圈（360°），彻底避免快速扫描时半圈回弹；
 * - 扫描完成刹那先平顺减速归正，随后短暂淡入绿色小对勾（0.8s）形成明确心理闭环。
 */
export const RefreshIcon: React.FC<RefreshIconProps> = ({ spinning, className = 'w-3.5 h-3.5' }) => {
  const [angle, setAngle] = useState(0);
  const [showDone, setShowDone] = useState(false);

  const wasSpinningRef = useRef(false);
  const lastStepAtRef = useRef(0);
  const spinIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const doneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const clearAllTimers = () => {
      if (spinIntervalRef.current) {
        clearInterval(spinIntervalRef.current);
        spinIntervalRef.current = null;
      }
      if (settleTimerRef.current) {
        clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
      if (doneTimerRef.current) {
        clearTimeout(doneTimerRef.current);
        doneTimerRef.current = null;
      }
    };

    if (spinning) {
      clearAllTimers();
      wasSpinningRef.current = true;
      setShowDone(false);

      const triggerTurn = () => {
        lastStepAtRef.current = Date.now();
        setAngle((prev) => prev + 360);
      };

      triggerTurn();
      spinIntervalRef.current = setInterval(triggerTurn, 440);
    } else if (wasSpinningRef.current) {
      wasSpinningRef.current = false;
      if (spinIntervalRef.current) {
        clearInterval(spinIntervalRef.current);
        spinIntervalRef.current = null;
      }

      // 等待当前这圈 ease-out 减速归正后再切换为完成小对勾
      const elapsed = Date.now() - lastStepAtRef.current;
      const settleDelay = Math.max(0, 480 - elapsed);

      settleTimerRef.current = setTimeout(() => {
        settleTimerRef.current = null;
        setShowDone(true);
        doneTimerRef.current = setTimeout(() => {
          doneTimerRef.current = null;
          setShowDone(false);
        }, 800);
      }, settleDelay);
    }

    return () => {
      // 仅卸载时清理；状态切换已在分支内按需处理
    };
  }, [spinning]);

  useEffect(() => {
    return () => {
      if (spinIntervalRef.current) clearInterval(spinIntervalRef.current);
      if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
      if (doneTimerRef.current) clearTimeout(doneTimerRef.current);
    };
  }, []);

  return (
    <span className={`relative inline-flex items-center justify-center ${className}`}>
      <RefreshCw
        className={`w-full h-full ${spinning ? 'text-foreground' : ''} ${
          showDone ? 'opacity-0 scale-75' : 'opacity-100 scale-100'
        }`}
        style={{
          transform: `rotate(${angle}deg)${showDone ? ' scale(0.75)' : ''}`,
          transition: 'transform 520ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease, color 180ms ease',
        }}
      />
      <Check
        strokeWidth={2.2}
        className={`w-full h-full absolute inset-0 text-[var(--success)] ${
          showDone ? 'opacity-100 scale-100' : 'opacity-0 scale-75 pointer-events-none'
        }`}
        style={{
          transition: 'opacity 180ms ease, transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      />
    </span>
  );
};
