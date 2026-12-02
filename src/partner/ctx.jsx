import { createContext, useContext } from 'react'
export const PartnerCtx = createContext(null)
export const usePartner = () => useContext(PartnerCtx)
