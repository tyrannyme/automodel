/** A colour made lighter or darker. */
export const shade = (color: string, by: number): string =>
  color.replace(/[0-9a-f]{2}/gi, (part) =>
    Math.min(255, Math.round(parseInt(part, 16) * by))
      .toString(16)
      .padStart(2, "0"),
  );
