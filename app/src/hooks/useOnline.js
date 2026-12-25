import { useEffect, useState } from "react";
import { isOnline, onOnlineChange } from "../offline";

export function useOnline() {
  const [online, setOnline] = useState(isOnline());

  useEffect(() => {
    const refresh = () => setOnline(isOnline());
    const timer = setTimeout(refresh, 0);
    const unsubscribe = onOnlineChange(refresh);
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, []);

  return online;
}
