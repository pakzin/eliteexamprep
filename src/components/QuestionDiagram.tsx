import Image from 'next/image'

import type { QuestionImage } from '@/lib/sessions'

/**
 * Question diagrams, rendered above the answer area with
 * next/image (Cloudinary URLs are allow-listed in next.config.mjs;
 * local uploads use relative /api/media/... URLs). Diagrams keep
 * their aspect ratio inside a muted frame and never stretch.
 */
export function QuestionDiagram({ images }: { images: QuestionImage[] }) {
  const usable = images.filter((image) => Boolean(image.url))
  if (usable.length === 0) return null
  return (
    <div className="space-y-3" aria-label="Question diagrams">
      {usable.map((image, i) => (
        <figure key={`${image.url}-${i}`} className="bg-muted/40 overflow-hidden rounded-xl border">
          <div className="relative aspect-[4/3] w-full sm:aspect-[16/9]">
            <Image
              src={image.url}
              alt={image.alt || 'Question diagram'}
              fill
              sizes="(max-width: 768px) 100vw, 672px"
              className="object-contain"
              priority={i === 0}
            />
          </div>
          {image.alt ? (
            <figcaption className="text-muted-foreground px-3 py-2 text-xs">{image.alt}</figcaption>
          ) : null}
        </figure>
      ))}
    </div>
  )
}
