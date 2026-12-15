import React, { useState } from 'react';
import { Upload } from 'lucide-react';
import { usePlatform } from '../../context/PlatformContext';
import type { Companion } from '../../types/domain';
import { BlossomButton } from '../../design-system/BlossomButton';

export const PartnerUnderReviewGate: React.FC<{ partner: Companion }> = ({ partner }) => {
  const { requestPartnerUploadUrl } = usePlatform();
  const [uploadedPath, setUploadedPath] = useState<string | null>(null);

  return (
    <section className="max-w-lg mx-auto rounded-[28px] verya-glass border-amber-400/35 p-6 space-y-4">
      <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-200">
        Application Under Review • {partner.status}
      </span>
      <h1 className="text-xl font-extrabold text-[#F8FAFC]">
        Partner Workspace Locked Until Admin Approval
      </h1>
      <p className="text-xs text-[#B8AEBF] leading-relaxed">
        Profile <span className="font-mono text-[#F8FAFC]">{partner.id}</span> currently holds{' '}
        <span className="font-mono text-[#FFB3D1]">
          app_metadata.role = &apos;{partner.app_metadata_role}&apos;
        </span>
        . Upload your private KYC document below; once verified by Admin, your role automatically promotes to{' '}
        <span className="font-mono">PARTNER</span>.
      </p>

      <BlossomButton
        type="button"
        onClick={async () => {
          const path = await requestPartnerUploadUrl('kyc', 'GOVT_ID');
          if (path) setUploadedPath(path);
        }}
      >
        <span className="inline-flex items-center gap-2">
          <Upload className="w-4 h-4" />
          {uploadedPath ? `Uploaded: ${uploadedPath}` : 'Upload Govt ID (Private kyc-documents)'}
        </span>
      </BlossomButton>
    </section>
  );
};
