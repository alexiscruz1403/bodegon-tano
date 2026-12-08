import { ImageResponse } from 'next/og';
import { BrandIcon } from '@/lib/brand-icon';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

/** iOS recorta sus propias esquinas: va a sangre, como el maskable. */
export default function AppleIcon() {
  return new ImageResponse(<BrandIcon size={180} maskable />, size);
}
