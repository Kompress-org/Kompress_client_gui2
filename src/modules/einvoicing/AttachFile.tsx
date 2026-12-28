import { useRef, useState } from "react";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { attachmentExtensions } from "./attachments";

/** Picks one file, then asks for a description when the invoice can carry it. */
export function AttachFile({ described, disabled, onAttach }: {
  described: boolean; disabled: boolean; onAttach: (file: File, description: string) => Promise<boolean | undefined>;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [description, setDescription] = useState("");
  return <>
    <input ref={picker} type="file" hidden accept={attachmentExtensions.map(name => "." + name).join(",")} onChange={event => {
      const input = event.currentTarget;
      setFile(input.files?.[0]);
      setDescription("");
      input.value = "";
    }} />
    {!file ? <Button variant="outline" disabled={disabled} onClick={() => picker.current?.click()}>{tr("postman-attach")}</Button>
      : <form className="flex min-w-0 basis-full flex-wrap items-end gap-2 text-sm" onSubmit={event => {
        event.preventDefault();
        // After a failure the file and its description stay for another try.
        void onAttach(file, description).then(added => { if (added) setFile(undefined); });
      }}>
        <bdi className="min-w-0 self-center font-medium">{file.name}</bdi>
        {described && <label className="grid min-w-0 gap-1">{tr("postman-attachment-description")}
          <Input value={description} disabled={disabled} onChange={event => setDescription(event.target.value)} />
        </label>}
        <Button type="submit" disabled={disabled}>{tr("postman-attach")}</Button>
        <Button type="button" variant="outline" disabled={disabled} onClick={() => setFile(undefined)}>{tr("common-cancel")}</Button>
      </form>}
  </>;
}
