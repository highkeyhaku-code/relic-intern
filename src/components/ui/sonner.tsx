import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => (
  <Sonner
    position="top-center"
    className="toaster group"
    toastOptions={{
      classNames: {
        toast: "group toast rounded-2xl border bg-card text-foreground shadow-lg font-sans",
        description: "text-muted-foreground",
      },
    }}
    {...props}
  />
);

export { Toaster };
