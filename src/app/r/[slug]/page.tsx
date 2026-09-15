import RoomShell from "@/components/RoomShell";

export default async function RoomPage({ params }: PageProps<"/r/[slug]">) {
  const { slug } = await params;
  return <RoomShell slug={slug} />;
}
