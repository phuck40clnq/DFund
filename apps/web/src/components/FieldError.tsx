export function FieldError({ id, message }: { id: string; message: string }) {
  return (
    <div className="field-error" id={id} role="alert">
      {message}
    </div>
  );
}
