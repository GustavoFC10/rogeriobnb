import { useEffect, useState } from 'react';

export default function usePropertyReview(url) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const current = url && result?.url === url && result.attempt === attempt ? result : null;

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const review = await response.json();
        if (!review || typeof review !== 'object' || Array.isArray(review)) throw new Error('Parecer inválido');
        if (!controller.signal.aborted) setResult({ url, attempt, review });
      } catch {
        if (!controller.signal.aborted) setResult({ url, attempt, failed: true });
      }
    }
    load();
    return () => controller.abort();
  }, [url, attempt]);

  return {
    review: current?.review ?? null,
    failed: Boolean(current?.failed),
    retry: () => setAttempt((value) => value + 1),
  };
}
