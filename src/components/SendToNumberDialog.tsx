import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { AlertCircle, ArrowUpRight } from "lucide-react";
import { cn } from "../lib/utils";
import { Input, inputClassName } from "./primitives/input";
import { Button, Modal } from "./ui";

type SendToNumberDialogProps = {
  accountName: string;
  onClose: () => void;
  onSend: (normalizedNumber: string, message: string | null) => void;
};

export function SendToNumberDialog({
  accountName,
  onClose,
  onSend,
}: SendToNumberDialogProps) {
  const [countryCode, setCountryCode] = useState("+62");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submittedRef = useRef(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittedRef.current) return;
    const ccDigits = countryCode.replace(/\D/g, "");
    const phoneDigits = phone.replace(/\D/g, "");
    const combined = `${ccDigits}${phoneDigits}`;

    if (combined.length < 7) {
      setError("Enter a valid phone number including country code.");
      return;
    }
    if (combined.length > 15) {
      setError("Phone number is too long. Use at most 15 digits including country code.");
      return;
    }

    submittedRef.current = true;
    onSend(`+${combined}`, message.trim() || null);
  }

  return (
    <Modal
      title="Send to number"
      description={`Open a direct chat on ${accountName} without saving the contact.`}
      fallbackFocusSelector="[data-account-active='true'], [data-focus-primary]"
      onClose={onClose}
    >
      <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
        <div className="grid grid-cols-[92px_minmax(0,1fr)] gap-2">
          <Input
            aria-label="Country code"
            value={countryCode}
            maxLength={6}
            onChange={(event) => {
              setCountryCode(event.target.value);
              if (error) setError(null);
            }}
          />
          <Input
            aria-label="Phone number"
            placeholder="812 3456 7890"
            value={phone}
            autoFocus
            data-autofocus
            inputMode="tel"
            maxLength={24}
            onChange={(event) => {
              setPhone(event.target.value);
              if (error) setError(null);
            }}
          />
        </div>
        <p className="text-[13px] leading-[1.45] text-ash">
          Include the country code. The contact does not need to be saved.
        </p>

        <label className="flex flex-col gap-2 min-w-0">
          <span className="text-[13px] leading-normal font-normal text-ink">
            Message (optional)
          </span>
          <textarea
            className={cn(inputClassName, "min-h-[88px] resize-y")}
            aria-label="Message (optional)"
            placeholder="Type the first message…"
            value={message}
            maxLength={4096}
            onChange={(event) => setMessage(event.target.value)}
          />
        </label>

        {error && (
          <p
            className="flex items-center gap-2 m-0 px-3 py-2.5 border border-hairline rounded-inputs bg-bone text-ink text-[13px] leading-[1.45] [overflow-wrap:anywhere] [&_svg]:flex-none"
            role="alert"
          >
            <AlertCircle size={16} aria-hidden="true" />
            {error}
          </p>
        )}

        <div className="flex justify-end flex-wrap gap-2 mt-1">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            trailingIcon={<ArrowUpRight size={15} aria-hidden="true" />}
          >
            Open in WhatsApp
          </Button>
        </div>
      </form>
    </Modal>
  );
}
