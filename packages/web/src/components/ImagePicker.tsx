import { useEffect, useRef, type ChangeEvent, type DragEvent, type ReactElement } from "react";

interface ImagePickerProps {
  files: File[];
  onChange: (files: File[]) => void;
}

export function ImagePicker({ files, onChange }: ImagePickerProps): ReactElement {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function paste(event: ClipboardEvent): void {
      const clipboardFiles = Array.from(event.clipboardData?.files ?? [])
        .filter((file) => file.type.startsWith("image/"));
      if (clipboardFiles.length > 0) {
        onChange([...files, ...clipboardFiles].slice(0, 12));
      }
    }
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [files, onChange]);

  function select(event: ChangeEvent<HTMLInputElement>): void {
    const selected = Array.from(event.target.files ?? [])
      .filter((file) => file.type.startsWith("image/"));
    onChange([...files, ...selected].slice(0, 12));
  }

  function drop(event: DragEvent<HTMLDivElement>): void {
    event.preventDefault();
    const dropped = Array.from(event.dataTransfer.files)
      .filter((file) => file.type.startsWith("image/"));
    onChange([...files, ...dropped].slice(0, 12));
  }

  return (
    <div
      className="image-picker"
      onDragOver={(event) => event.preventDefault()}
      onDrop={drop}
    >
      <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={select} />
      <span>{files.length === 0 ? "Drag images here or paste a screenshot" : `${files.length} image(s) selected`}</span>
      {files.length > 0 && (
        <button type="button" onClick={() => onChange([])}>Clear images</button>
      )}
    </div>
  );
}
