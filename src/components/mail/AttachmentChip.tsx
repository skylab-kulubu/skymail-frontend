'use client';

import { Button, cn, Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle, IconButton, Progress } from '@skylab-kulubu/skylcn-ui';
import { Download, Eye, FileArchive, FileImage, FileText, File as FileIcon, RotateCw, X, type LucideIcon } from 'lucide-react';
import { formatBytes } from './format';
import type { AttachmentInfo } from './types';

const PREVIEWABLE = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf']);

/** Images and PDFs open inside the page (SPEC §7.1); SVG never does, it can carry script. */
export function isPreviewable(contentType: string): boolean {
  return PREVIEWABLE.has(contentType.toLowerCase().split(';')[0].trim());
}

function iconFor(contentType: string): LucideIcon {
  const type = contentType.toLowerCase();
  if (type.startsWith('image/')) return FileImage;
  if (type === 'application/pdf' || type.startsWith('text/')) return FileText;
  if (type.includes('zip') || type.includes('compressed')) return FileArchive;
  return FileIcon;
}

export type AttachmentChipStatus = 'ready' | 'uploading' | 'error';

export type AttachmentChipProps = Readonly<{
  attachment: Pick<AttachmentInfo, 'name' | 'size' | 'contentType' | 'href'>;
  status?: AttachmentChipStatus;
  /** 0 to 100 while uploading; leave it out when the length is unknown. */
  progress?: number;
  /** Why the upload failed. */
  error?: string;
  /** Opens the preview; offered for images and PDFs. */
  onPreview?: () => void;
  onRemove?: () => void;
  onRetry?: () => void;
  className?: string;
}>;

/**
 * One attachment as a card: its kind, name and size, then what can be done
 * with it. A received file previews (images, PDFs) and downloads; a file being
 * attached shows its upload's progress, or why it failed with a retry.
 */
export function AttachmentChip({ attachment, status = 'ready', progress, error, onPreview, onRemove, onRetry, className }: AttachmentChipProps) {
  const Icon = iconFor(attachment.contentType);
  const previewable = onPreview && status === 'ready' && isPreviewable(attachment.contentType);
  return (
    <div
      data-slot="attachment-chip"
      data-status={status}
      className={cn(
        'flex w-full min-w-0 flex-col gap-1.5 rounded-md border bg-card px-2.5 py-2 sm:w-64',
        status === 'error' ? 'border-destructive/40' : 'border-border',
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <Icon aria-hidden className={cn('size-5 shrink-0', status === 'error' ? 'text-destructive' : 'text-muted-foreground')} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium text-foreground" title={attachment.name}>
            {attachment.name}
          </p>
          <p className="text-3xs text-muted-foreground">{formatBytes(attachment.size)}</p>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {previewable ? <IconButton icon={Eye} label={`Ön izle: ${attachment.name}`} variant="ghost" size="icon-xs" onClick={onPreview} /> : null}
          {status === 'ready' && attachment.href ? (
            <IconButton
              icon={Download}
              label={`İndir: ${attachment.name}`}
              variant="ghost"
              size="icon-xs"
              render={<a href={attachment.href} download={attachment.name} />}
              nativeButton={false}
            />
          ) : null}
          {status === 'error' && onRetry ? <IconButton icon={RotateCw} label={`Yeniden dene: ${attachment.name}`} variant="ghost" size="icon-xs" onClick={onRetry} /> : null}
          {onRemove ? <IconButton icon={X} label={`Kaldır: ${attachment.name}`} variant="ghost" size="icon-xs" onClick={onRemove} /> : null}
        </div>
      </div>
      {status === 'uploading' ? <Progress value={progress ?? null} aria-label={`${attachment.name} yükleniyor`} /> : null}
      {status === 'error' ? (
        <p role="alert" className="text-3xs text-destructive">
          {error ?? 'Yüklenemedi.'}
        </p>
      ) : null}
    </div>
  );
}

export type AttachmentPreviewProps = Readonly<{
  attachment: AttachmentInfo | null;
  onOpenChange: (open: boolean) => void;
}>;

/** An image or PDF attachment inside the page, with its download beside it. */
export function AttachmentPreview({ attachment, onOpenChange }: AttachmentPreviewProps) {
  const source = attachment ? (attachment.previewHref ?? attachment.href) : undefined;
  const pdf = attachment?.contentType.toLowerCase().startsWith('application/pdf');
  return (
    <Dialog open={attachment !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="truncate">{attachment?.name}</DialogTitle>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-3">
          {source && attachment ? (
            pdf ? (
              <iframe src={source} title={attachment.name} className="h-[70vh] w-full rounded-md border border-border bg-white" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- an attachment from this site, not a page image
              <img src={source} alt={attachment.name} className="mx-auto max-h-[70vh] max-w-full rounded-md object-contain" />
            )
          ) : null}
          {attachment?.href ? (
            <Button variant="outline" size="sm" className="self-end" render={<a href={attachment.href} download={attachment.name} />} nativeButton={false}>
              <Download aria-hidden /> İndir
            </Button>
          ) : null}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
