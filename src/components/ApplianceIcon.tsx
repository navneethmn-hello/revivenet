import React from 'react';
import {
  Fan,
  Wind,
  Flame,
  WashingMachine,
  Refrigerator,
  Snowflake,
  Droplet,
  UtensilsCrossed,
  Radio,
  Filter,
  Laptop,
  Zap,
  Monitor,
  Plug,
  Wrench,
} from 'lucide-react';

interface ApplianceIconProps {
  name: string;
  className?: string;
}

export const ApplianceIcon: React.FC<ApplianceIconProps> = ({ name, className = 'w-5 h-5' }) => {
  switch (name) {
    case 'Fan':
      return <Fan className={className} />;
    case 'Wind':
      return <Wind className={className} />;
    case 'Flame':
      return <Flame className={className} />;
    case 'WashingMachine':
      return <WashingMachine className={className} />;
    case 'Refrigerator':
      return <Refrigerator className={className} />;
    case 'Snowflake':
      return <Snowflake className={className} />;
    case 'Droplet':
      return <Droplet className={className} />;
    case 'UtensilsCrossed':
      return <UtensilsCrossed className={className} />;
    case 'Radio':
      return <Radio className={className} />;
    case 'Filter':
      return <Filter className={className} />;
    case 'Laptop':
      return <Laptop className={className} />;
    case 'Zap':
      return <Zap className={className} />;
    case 'Monitor':
      return <Monitor className={className} />;
    case 'Plug':
      return <Plug className={className} />;
    default:
      return <Wrench className={className} />;
  }
};
