import Image from 'next/image'

export function LandingScreenshot({
  src,
  alt,
  caption,
  priority = false,
}: {
  src: string
  alt: string
  caption: string
  priority?: boolean
}) {
  return (
    <figure>
      <div className="overflow-hidden rounded-xl bg-card shadow-sm ring-1 ring-border">
        <Image
          src={src}
          alt={alt}
          width={1280}
          height={800}
          sizes="(max-width: 1200px) 100vw, 1200px"
          priority={priority}
          className="h-auto w-full"
        />
      </div>
      <figcaption className="mt-2 text-sm text-muted-foreground">{caption}</figcaption>
    </figure>
  )
}
