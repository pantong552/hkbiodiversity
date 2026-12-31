'use client';

import React, { createContext, useContext, useState } from 'react';
import type { TaxaType } from '@/components/search/TaxaGroupSwitcher';

export interface PendingTaxonomyFilter {
  level: string;
  value: string;
  taxaType?: TaxaType;
}

interface SpeciesPanelContextType {
  openSpeciesIds: string[];
  activeSpeciesId: string | null;
  isExpanded: boolean;
  isGalleryOpen: boolean;
  addSpecies: (id: string) => void;
  removeSpecies: (id: string) => void;
  setActiveSpecies: (id: string) => void;
  toggleExpand: (expand?: boolean) => void;
  setGalleryOpen: (open: boolean) => void;
  isUploadModalOpen: boolean;
  setUploadModalOpen: (open: boolean) => void;
  isFilterOpen: boolean;
  setIsFilterOpen: (open: boolean) => void;
  isAccountOpen: boolean;
  setIsAccountOpen: (open: boolean) => void;
  isEditModalOpen: boolean;
  setIsEditModalOpen: (open: boolean) => void;
  isAutoIdOpen: boolean;
  setAutoIdOpen: (open: boolean) => void;
  isLightboxOpen: boolean;
  setLightboxOpen: (open: boolean) => void;
  profilePictureMap: Record<string, string | null>;
  updateProfilePicture: (taxaId: string, url: string | null) => void;
  pendingTaxonomyFilter: PendingTaxonomyFilter | null;
  setPendingTaxonomyFilter: (filter: PendingTaxonomyFilter | null) => void;
  skipNextAutoCollapse: () => void;
  skipAutoCollapseRef: React.MutableRefObject<boolean>;
}

const SpeciesPanelContext = createContext<SpeciesPanelContextType | undefined>(undefined);

export const SpeciesPanelProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [openSpeciesIds, setOpenSpeciesIds] = useState<string[]>([]);
  const [activeSpeciesId, setActiveSpeciesId] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isGalleryOpen, setIsGalleryOpen] = useState(false);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isAutoIdOpen, setAutoIdOpen] = useState(false);
  const [profilePictureMap, setProfilePictureMap] = useState<Record<string, string | null>>({});
  const [pendingTaxonomyFilter, setPendingTaxonomyFilter] = useState<PendingTaxonomyFilter | null>(null);

  const updateProfilePicture = (taxaId: string, url: string | null) => {
    setProfilePictureMap(prev => ({
      ...prev,
      [taxaId]: url
    }));
  };

  const addSpecies = React.useCallback((id: string) => {
    setOpenSpeciesIds((prev) => {
      if (prev.includes(id)) {
        setActiveSpeciesId(id);
        setIsExpanded(true);
        return prev;
      }
      
      const newList = [...prev, id];
      // 限制最多 5 個標籤，移除最早開啟的
      if (newList.length > 5) {
        newList.shift();
      }
      
      setActiveSpeciesId(id);
      setIsExpanded(true);
      return newList;
    });
  }, []);

  const removeSpecies = (id: string) => {
    setOpenSpeciesIds((prev) => {
      const newList = prev.filter((item) => item !== id);
      if (activeSpeciesId === id) {
        setActiveSpeciesId(newList.length > 0 ? newList[newList.length - 1] : null);
        if (newList.length === 0) setIsExpanded(false);
      }
      return newList;
    });
  };

  const setActiveSpecies = (id: string) => {
    setActiveSpeciesId(id);
    setIsExpanded(true);
  };

  const toggleExpand = (expand?: boolean) => {
    setIsExpanded((prev) => (expand !== undefined ? expand : !prev));
  };

  const [isLightboxOpen, setLightboxOpen] = useState(false);

  const setUploadModalOpen = (open: boolean) => {
    setIsUploadModalOpen(open);
  };

  const setGalleryOpen = (open: boolean) => {
    setIsGalleryOpen(open);
  };

  const skipAutoCollapseRef = React.useRef<boolean>(false);
  const skipNextAutoCollapse = () => {
    skipAutoCollapseRef.current = true;
  };

  return (
    <SpeciesPanelContext.Provider
      value={{
        openSpeciesIds,
        activeSpeciesId,
        isExpanded,
        isGalleryOpen,
        addSpecies,
        removeSpecies,
        setActiveSpecies,
        toggleExpand,
        setGalleryOpen,
        isUploadModalOpen,
        setUploadModalOpen,
        isFilterOpen,
        setIsFilterOpen,
        isAccountOpen,
        setIsAccountOpen,
        isEditModalOpen,
        setIsEditModalOpen,
        isAutoIdOpen,
        setAutoIdOpen,
        isLightboxOpen,
        setLightboxOpen,
        profilePictureMap,
        updateProfilePicture,
        pendingTaxonomyFilter,
        setPendingTaxonomyFilter,
        skipNextAutoCollapse,
        skipAutoCollapseRef,
      }}
    >
      {children}
    </SpeciesPanelContext.Provider>
  );
};

export const useSpeciesPanel = () => {
  const context = useContext(SpeciesPanelContext);
  if (context === undefined) {
    throw new Error('useSpeciesPanel must be used within a SpeciesPanelProvider');
  }
  return context;
};
