pub mod decimal;

pub mod proto {
    pub mod google {
        pub mod protobuf {
            tonic::include_proto!("google.protobuf");
        }
    }

    pub mod komp_ac {
        pub mod accounting { tonic::include_proto!("komp_ac.accounting"); }
        pub mod analytics { tonic::include_proto!("komp_ac.analytics"); }
        pub mod auth { tonic::include_proto!("komp_ac.auth"); }
        pub mod backup { tonic::include_proto!("komp_ac.backup"); }
        pub mod common { tonic::include_proto!("komp_ac.common"); }
        pub mod document_data { tonic::include_proto!("komp_ac.document_data"); }
        pub mod ecb { tonic::include_proto!("komp_ac.ecb"); }
        pub mod exchange_rates { tonic::include_proto!("komp_ac.exchange_rates"); }
        pub mod search { tonic::include_proto!("komp_ac.search"); }
        pub mod search2 { tonic::include_proto!("komp_ac.search2"); }
        pub mod table_definition { tonic::include_proto!("komp_ac.table_definition"); }
        pub mod table_script { tonic::include_proto!("komp_ac.table_script"); }
        pub mod table_structure { tonic::include_proto!("komp_ac.table_structure"); }
        pub mod table_validation { tonic::include_proto!("komp_ac.table_validation"); }
        pub mod tables_data { tonic::include_proto!("komp_ac.tables_data"); }
    }
}

