import { HelpCenterCollection } from '../../../modules/support/ui/help-center-collection';
import { HelpCenterFrame } from '../../../modules/support/ui/help-center-frame';
import { getHelpCenterViewer } from '../../../modules/support/application/help-center-viewer';

export default async function NorthstarSupportCollectionPage() {
  const viewer = await getHelpCenterViewer();
  return (
    <HelpCenterFrame viewer={viewer}>
      <HelpCenterCollection />
    </HelpCenterFrame>
  );
}
