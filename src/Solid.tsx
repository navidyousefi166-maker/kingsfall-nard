const faces = [
  [0, 2, 6, 8],
  [0, 2, 4, 6, 8],
  [],
  [0, 8],
  [0, 2, 3, 5, 6, 8],
  [0, 4, 8],
];
export function Solid() {
  return (
    <div className="solid" aria-hidden="true">
      {faces.map((dots, i) => (
        <b key={i}>
          {dots.length ? (
            dots.map((n) => (
              <i
                key={n}
                style={{
                  gridArea: 1 + Math.floor(n / 3) + " / " + (1 + (n % 3)),
                }}
              />
            ))
          ) : (
            <strong>K</strong>
          )}
        </b>
      ))}
    </div>
  );
}
