'use client';

import Image from 'next/image';
import { useState } from 'react';

export function AuthBackdrop({ title, children }: { title: string; children: React.ReactNode }) {
  const [failed, setFailed] = useState(false);
  return (
    <main id="main" tabIndex={-1} className="relative flex min-h-screen items-center justify-center px-4 py-10">
      {failed ? (
        <div className="clinic-mesh absolute inset-0" />
      ) : (
        <Image
          src="/images/clinic-hero.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          className="object-cover"
          placeholder="blur"
          blurDataURL="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAkGBxISEhUQEhIVFRUVFRUVFRUVFRUWFhUVFRUYHSggGBolGxUVITEhJSkrLi4uFx8zODMtNygtLisBCgoKDg0OGhAQGy0lHyUtLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLf/AABEIAAEAAQMBIgACEQEDEQH/xAAbAAABBQEBAAAAAAAAAAAAAAADAAIEBQYBB//EABQBAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAGf/9k="
          onError={() => setFailed(true)}
        />
      )}
      <div className="auth-overlay absolute inset-0" />
      <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-10" aria-hidden>
        <pattern id="plus" width="28" height="28" patternUnits="userSpaceOnUse">
          <path d="M14 6v16M6 14h16" stroke="white" strokeWidth="1" />
        </pattern>
        <rect width="100%" height="100%" fill="url(#plus)" />
      </svg>
      <div className="relative z-10 w-full max-w-lg">
        <p className="text-sm font-medium text-teal-100">TIRH eClinic</p>
        <h1 className="mt-2 text-3xl font-semibold text-white">{title}</h1>
        <div className="glass mt-6 rounded-control border border-white/40 p-5 text-ink shadow-lift">
          {children}
        </div>
      </div>
    </main>
  );
}
