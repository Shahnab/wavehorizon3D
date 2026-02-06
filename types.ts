export interface Dataset {
    label: string;
    color: string;
    values: number[];
    speed: number;
  }
  
  export interface ChartData {
    labels: string[];
    datasets: Dataset[];
  }
  
  export interface SceneProps {
    data: ChartData;
    showGrid: boolean;
  }
  