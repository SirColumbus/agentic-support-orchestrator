import { getHelpCenterViewer } from '../modules/support/application/help-center-viewer';
import { HelpCenterFrame } from '../modules/support/ui/help-center-frame';
import { HelpCenterHome } from '../modules/support/ui/help-center-home';

interface PageProperties {
  readonly searchParams: Promise<{
    readonly conversation?: string;
    readonly support?: string;
  }>;
}

export default async function HomePage({ searchParams }: PageProperties) {
  const [{ conversation, support }, viewer] = await Promise.all([
    searchParams,
    getHelpCenterViewer(),
  ]);

  return (
    <HelpCenterFrame
      autoOpenSupport={support === 'open' || support === 'history'}
      initialConversationId={conversation}
      initialSupportView={support === 'history' ? 'history' : 'conversation'}
      viewer={viewer}
    >
      <HelpCenterHome />
    </HelpCenterFrame>
  );
}
