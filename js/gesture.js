export function countExtendedFingers(landmarks) {
  if (!landmarks || landmarks.length < 21) return 0;

  const pairs = [
    [8, 6],
    [12, 10],
    [16, 14],
    [20, 18],
  ];

  let count = 0;
  for (const [tip, pip] of pairs) {
    if (landmarks[tip].y < landmarks[pip].y) {
      count += 1;
    }
  }
  return count;
}