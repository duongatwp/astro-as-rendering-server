import { useState } from 'react';

export default function HeartButton() {
  const [count, setCount] = useState(0);

  return (
    <button
      type="button"
      onClick={() => setCount((c) => c + 1)}
      aria-label="Like"
      className="heart-btn"
    >
      ♥ <span>{count}</span>
    </button>
  );
}
