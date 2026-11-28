'use client';

import Image from 'next/image';
import { useState } from 'react';
import { t } from '@/lib/i18n';

export function AuthBackdrop({ title, children }: { title: string; children: React.ReactNode }) {
  const [failed, setFailed] = useState(false);

  return (
    <main id="main" tabIndex={-1} className="relative min-h-screen md:grid md:grid-cols-2">
      <section className="relative min-h-[42vh] overflow-hidden md:min-h-screen">
        {failed ? (
          <div className="clinic-mesh absolute inset-0" aria-hidden />
        ) : (
          <Image
            src="/images/clinic-hero.jpg"
            alt=""
            fill
            priority
            sizes="(min-width: 768px) 50vw, 100vw"
            className="object-cover object-center"
            placeholder="blur"
            blurDataURL="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAkGBxISEhUQEhIVFRUVFRUVFRUVFRUWFhUVFRUYHSggGBolGxUVITEhJSkrLi4uFx8zODMtNygtLisBCgoKDg0OGhAQGy0lHyUtLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLf/AABEIAAEAAQMBIgACEQEDEQH/xAAbAAABBQEBAAAAAAAAAAAAAAADAAIEBQYBB//EABQBAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAGf/9k="
            onError={() => setFailed(true)}
          />
        )}
        <div className="auth-overlay absolute inset-0" aria-hidden />
        <div className="absolute inset-x-0 bottom-0 p-6 pb-8 sm:p-8 sm:pb-10 md:p-10 md:pb-12">
          <p className="text-sm font-medium tracking-wide text-teal-100">{t('appName')}</p>
          <p className="mt-2 max-w-md text-2xl font-semibold leading-snug text-white sm:text-3xl">{t('tagline')}</p>
        </div>
      </section>

      <section className="auth-panel relative z-[1] flex items-center justify-center border-t border-line bg-[#f4f7f6] px-5 py-10 sm:px-10 md:min-h-screen md:border-l md:border-t-0">
        <div className="w-full max-w-[22rem]">
          <h1 className="text-3xl font-semibold tracking-tight text-ink">{title}</h1>
          <div className="mt-8 space-y-5">{children}</div>
        </div>
      </section>
    </main>
  );
}
