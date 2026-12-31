import { useAnimated } from '../lib/motion';

/** A number that counts up or down to its new value. */
export default function RollingNumber({ value, format = (n) => Math.round(n) }) {
  const [shown] = useAnimated([value]);
  return format(shown);
}
