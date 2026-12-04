import { Redirect, useLocalSearchParams } from "expo-router";

/** Compare-all-three is removed. Old /compare/:id links open the single-company result. */
export default function CompareScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Redirect href={`/result/${id}`} />;
}
